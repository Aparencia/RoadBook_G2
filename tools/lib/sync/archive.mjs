import { crc32 } from 'node:zlib';

// Three fixed, uncompressed UTF-8 entries. No user-controlled archive paths.
export function archive(messages,time) {
  const index = {id:'test',inserted_at:time,updated_at:time};
  const session = {...index,title:'RoadBook Sync',current_message_id:messages.length,
    messages:messages.map(([role,content],i)=>({
      id:i+1,parent_id:i || null,role:role.toUpperCase(),status:'FINISHED',inserted_at:time,
      fragments:[{type:role === 'user' ? 'REQUEST' : 'RESPONSE',content}]
    }))};
  const local = [], central = [];
  let offset = 0;
  for (const [file,value] of Object.entries({'manifest.json':{export_format_version:3},
    'chat_session_index.json':[index],'chat_sessions/test.json':session})) {
    const name = Buffer.from(file), data = Buffer.from(JSON.stringify(value));
    const h = Buffer.alloc(30), c = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50);
    h.writeUInt16LE(20,4);
    h.writeUInt16LE(33,12);
    h.writeUInt32LE(crc32(data),14);
    h.writeUInt32LE(data.length,18);
    h.writeUInt32LE(data.length,22);
    h.writeUInt16LE(name.length,26);
    c.writeUInt32LE(0x02014b50);
    c.writeUInt16LE(20,4);
    h.copy(c,6,4);
    c.writeUInt32LE(offset,42);
    local.push(h,name,data);
    central.push(c,name);
    offset += h.length + name.length + data.length;
  }
  const end = Buffer.alloc(22), directory = Buffer.concat(central);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(3,8);
  end.writeUInt16LE(3,10);
  end.writeUInt32LE(directory.length,12);
  end.writeUInt32LE(offset,16);
  return Buffer.concat([...local,directory,end]);
}
