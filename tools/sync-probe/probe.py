"""R-015.1 Windows only. Synthetic text, no profile writes or inference."""
import datetime
import json
import os
from pathlib import Path
import subprocess
import tempfile
import threading
import uuid
import zipfile

DSH = Path(os.environ.get('ROADBOOK_DSH', r'D:\Program Files\AICode\DSH\DeepSeek Harness.exe'))
HELPER = Path(__file__).with_name('probe.mjs').resolve()
STAMP = datetime.datetime.now(datetime.UTC).isoformat(timespec='milliseconds').replace('+00:00', 'Z')


def check(ok, detail):
    if not ok:
        raise ValueError(detail)


def deepseek(root, prefix, rows):
    index = dict(id='test', inserted_at=STAMP, updated_at=STAMP)
    messages = []
    for i, (role, text) in enumerate(rows):
        fragment = dict(type='REQUEST' if role == 'user' else 'RESPONSE', content=text)
        messages.append(dict(id=i+1, parent_id=i or None, role=role.upper(),
                             status='FINISHED', inserted_at=STAMP, fragments=[fragment]))
    session = dict(**index, title='RoadBook Sync', messages=messages, current_message_id=len(rows))
    with zipfile.ZipFile(root / (prefix+'.zip'), 'x') as z:
        z.writestr('manifest.json', json.dumps(dict(export_format_version=3)))
        z.writestr('chat_session_index.json', json.dumps([index]))
        z.writestr('chat_sessions/test.json', json.dumps(session))
    for mode in ('write', 'read'):
        subprocess.run([DSH, HELPER, mode, prefix], cwd=root, timeout=25, check=True,
                       env=dict(os.environ, ELECTRON_RUN_AS_NODE='1', DSH_HOME=str(root/prefix)))
    log = json.loads((root / (prefix+'.json')).read_bytes())
    check(log['meta']['cwd'] == str(root) and log['meta']['version'] == 4, 'DSH workspace or version')
    out = []
    for event in log['events']:
        if event['type'] in ('user/message', 'assistant/message'):
            data = event['data']
            msg = data.get('message', data)
            out.append((msg['role'], ''.join(b['text'] for b in msg['content'])))
    return out


class Server:
    def __init__(self, root):
        env = dict(os.environ, CODEX_HOME=str(root/'cx'), HOME=str(root), USERPROFILE=str(root),
                   CLAUDE_CONFIG_DIR=str(root/'.claude'))
        env.update(HTTP_PROXY='http://127.0.0.1:1', HTTPS_PROXY='http://127.0.0.1:1', NO_PROXY='localhost,127.0.0.1')
        for key in ('OPENAI_API_KEY','CODEX_API_KEY','CODEX_THREAD_ID'):
            env.pop(key, None)
        self.p = subprocess.Popen(['codex','app-server'], cwd=root, env=env, encoding='utf8',
                                  stdin=subprocess.PIPE, stdout=subprocess.PIPE)

        self.deadline = threading.Timer(40, self.p.kill)
        self.deadline.start()

    def __enter__(self):
        self.call('initialize', dict(clientInfo=dict(name='rbtest',version='1'),
                                     capabilities=dict(experimentalApi=True)))
        self.send(dict(method='initialized'))
        return self

    def send(self, obj):
        print(json.dumps(obj), file=self.p.stdin, flush=True)

    def receive(self, accept):
        for line in self.p.stdout:
            obj = json.loads(line)
            if accept(obj):
                check('error' not in obj, str(obj.get('error'))[:240])
                return obj
            if 'method' in obj and 'id' in obj:
                raise RuntimeError('unexpected server request')
        raise RuntimeError('server disconnected')

    def call(self, method, params):
        request = str(uuid.uuid4())
        self.send(dict(method=method, id=request, params=params))
        return self.receive(lambda o: o.get('id') == request)['result']

    def __exit__(self, *args):
        self.deadline.cancel()
        self.p.stdin.close()
        try:
            self.p.wait(timeout=10)
        except subprocess.TimeoutExpired:
            self.p.kill()
            self.p.wait()
            raise


def codex(root, rows):
    folder = root/'.claude'/'projects'/'roadbook'
    folder.mkdir(parents=True)
    sid, parent = str(uuid.uuid4()), None
    source = folder/(sid+'.jsonl')
    with source.open('x', encoding='utf8') as f:
        for role, text in rows:
            uid = str(uuid.uuid4())
            msg = dict(role=role, content=[dict(type='text', text=text)])
            row = dict(type=role, message=msg, timestamp=STAMP, cwd=str(root), sessionId=sid,
                       uuid=uid, parentUuid=parent, isSidechain=False)
            print(json.dumps(row), file=f)
            parent = uid
    with Server(root) as server:
        items = server.call('externalAgentConfig/detect', dict(cwds=[str(root)],includeHome=True))['items']
        check(any(sid in json.dumps(x) for x in items), 'synthetic source not detected')
        session = dict(path=str(source), cwd=str(root), title='RoadBook Sync')
        item = dict(itemType='SESSIONS', description='R015', cwd=str(root), details=dict(sessions=[session]))
        job = server.call('externalAgentConfig/import', dict(migrationItems=[item]))['importId']
        result = server.receive(lambda o: o.get('method')=='externalAgentConfig/import/completed'
                                and o['params']['importId']==job)['params']['itemTypeResults'][0]
        check(not result['failures'] and len(result['successes'])==1, 'import failed')
        tid = result['successes'][0]['target']
    with Server(root) as server:
        check(any(t['id']==tid for t in server.call('thread/list', {})['data']), 'not listed')
        thread = server.call('thread/resume', dict(threadId=tid))['thread']
        check(Path(thread['cwd']) == root, 'Codex workspace')
        out = []
        for turn in thread['turns']:
            for item in turn['items']:
                if item['type']=='userMessage':
                    out.append(('user',''.join(b['text'] for b in item['content'])))
                elif item['type']=='agentMessage':
                    out.append(('assistant',item['text']))
        if out and out[-1] == ('assistant','<EXTERNAL SESSION IMPORTED>'):
            out.pop()
        return out


def verify(expected, actual):
    check(actual == expected, 'role, order or text changed')


if __name__ == '__main__':
    token = uuid.uuid4().hex
    rows = [('user','记住 '+token), ('assistant','收到 '+token),
            ('user','给出代码'), ('assistant','```js\nconsole.log(15)\n```')]
    for bad in (rows[:-1], rows[::-1]):
        try:
            verify(rows,bad)
        except ValueError:
            continue
        raise RuntimeError('negative control accepted')
    print('negative controls 2/2')
    with tempfile.TemporaryDirectory(prefix='rb015-') as folder:
        root = Path(folder).resolve()
        (root/'cx').mkdir()
        source = deepseek(root,'before',rows)
        verify(rows,source)
        received = codex(root,source)
        verify(rows,received)
        print('DSH v4 -> Codex detect/import/list/resume 4/4')
        verify(rows,deepseek(root,'after',received))
        print('Codex -> DSH ZIP/import/strict reopen 4/4 (host registration stubbed)')
