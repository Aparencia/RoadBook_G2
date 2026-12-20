// tools/lib/diagrams.mjs · 图导唯一数据源：六类开发阶段的选图目录与 RoadBook 阶段映射
// 只给“问什么、何时用”的建议；不读盘、不画图、不判断图画得好不好。

function phase(id, name, intent, diagrams) {
  return Object.freeze({
    id,
    name,
    intent,
    diagrams: Object.freeze(diagrams.map((item) => Object.freeze(item))),
  });
}

export const PHASES = Object.freeze([
  phase('requirements', '需求/分析', '先对齐要解决的问题、角色与数据边界，不急着定实现。', [
    {
      name: '用例图',
      question: '谁要完成什么目标？系统边界和参与者在哪里？',
      when: '角色、目标或范围有分歧时先画；每个用例写清触发条件与可观察结果。',
    },
    {
      name: '数据流图（DFD）',
      question: '数据从哪来、经过哪些处理、存到哪里、交给谁？',
      when: '需要对齐输入、输出、数据存储和外部接口时画；不要在同一张图混入控制流或调用顺序。',
    },
    {
      name: 'ER 图（实体-关系图）',
      question: '业务里有哪些实体、属性与关系？基数和约束是什么？',
      when: '需求里出现需要长期保存的数据或复杂关系时画；只做一次性的计算或没有持久化数据时不画。',
    },
  ]),

  phase('architecture', '总体/架构设计', '从整体拆到部件，先看边界、依赖方向与运行位置。', [
    {
      name: '系统架构图',
      question: '系统由哪些大部件组成，边界、外部系统与关键依赖在哪里？',
      when: '需要对齐整体结构、关键依赖或技术取舍时先画；别让一张图同时承担类图和部署图的细节。',
    },
    {
      name: '模块结构图',
      question: '代码/职责如何分块，谁依赖谁，允许谁调用谁？',
      when: '模块拆分、依赖方向或改动边界需要说清时画；把禁止的依赖也标出来。',
    },
    {
      name: 'HIPO 图',
      question: '层次结构里每个模块负责什么输入、处理和输出？',
      when: '需要把功能层次与每层的输入/处理/输出串起来时画。',
    },
    {
      name: '层次图',
      question: '模块或职责的上下级、包含关系是什么？',
      when: '只需要表达分解层次、不强调调用顺序或数据流时画。',
    },
    {
      name: '部署图',
      question: '哪些进程或制品运行在哪些节点上，如何通信？',
      when: '涉及多进程、主机、容器、网络边界或外部服务时画；本仓库这种单进程 CLI 可不画。',
    },
    {
      name: '组件图',
      question: '可替换的组件及其提供的接口、依赖的接口是什么？',
      when: '需要明确组件契约、接口或复用边界时画。',
    },
  ]),

  phase('detailed', '详细/程序设计', '把局部逻辑写到可验证；按要回答的问题选一种主视图。', [
    {
      name: '程序流程图',
      question: '这个算法或处理步骤按什么顺序走，分支和循环在哪里？',
      when: '步骤顺序或边界条件容易说不清时画；一张图只讲一个过程。',
    },
    {
      name: 'N-S 图（盒图）',
      question: '结构化程序的分支、循环和顺序如何嵌套？',
      when: '需要强调结构化控制流、禁止随意跳转时画。',
    },
    {
      name: 'PAD 图（问题分析图）',
      question: '问题如何按顺序、选择、循环从左到右逐步分解？',
      when: '需要同时看问题分解与算法控制结构时画。',
    },
    {
      name: '控制流图',
      question: '基本块之间有哪些可达路径、分支和汇合？',
      when: '分析分支覆盖、环路或异常路径时画。',
    },
    {
      name: '调用图',
      question: '哪个入口会调用哪些函数或模块，到达哪些边界？',
      when: '评估改动影响面、定位入口或审查模块交互时画。',
    },
    {
      name: '状态图',
      question: '对象或系统有哪些状态，什么事件触发迁移，哪些迁移不允许？',
      when: '行为随状态变化、存在生命周期约束时画。',
    },
    {
      name: '活动图',
      question: '业务或控制流中哪些动作可并行、哪里同步、谁负责？',
      when: '需要表达工作流、并行分支或跨角色协作时画。',
    },
    {
      name: '时序图',
      question: '多个参与者按时间顺序怎样交换消息，失败在哪一步返回？',
      when: '接口或模块交互顺序、超时或失败恢复是关键时画。',
    },
    {
      name: '判定表',
      question: '多个条件组合分别触发什么动作，有没有遗漏、冲突或冗余？',
      when: '条件多、组合多、规则容易漏分支时画；可穷举时优先于判定树。',
    },
    {
      name: '判定树',
      question: '条件如何逐层收窄到对应动作？',
      when: '规则可以自然分层、想让人快速读决策路径时画；组合多时与判定表互校。',
    },
  ]),

  phase('oo', '面向对象设计', '看对象职责、协作、生命周期和组件边界，不替数据库或部署图包办全部。', [
    {
      name: 'UML 类图',
      question: '有哪些类、属性、操作，继承、组合与依赖关系是什么？',
      when: '需要看清静态类型结构与职责归属时画；没有类型结构或类层次时别硬画。',
    },
    {
      name: '对象图',
      question: '某一时刻有哪些对象实例，它们如何连接、值是什么？',
      when: '需要举例说明复杂对象关系或某个快照时画。',
    },
    {
      name: '用例图',
      question: '参与者与系统提供的用例之间是什么关系？',
      when: '面向对象设计需要回看系统边界与角色目标时画；不要用它画调用顺序。',
    },
    {
      name: '时序图',
      question: '对象实例按时间顺序如何发消息、返回或自调用？',
      when: '需要把一次用例或接口落到对象交互时画。',
    },
    {
      name: '协作图/通信图',
      question: '对象之间有哪些连接，消息沿连接如何编号传递？',
      when: '连接关系比时间顺序更关键时画；与时序图二选一或互校。',
    },
    {
      name: '状态图',
      question: '一个对象在其生命周期内经历哪些状态和事件？',
      when: '对象行为随状态变化、需要定义迁移条件时画。',
    },
    {
      name: '活动图',
      question: '对象或参与者围绕一个业务流程如何分工、分支与合流？',
      when: '业务流程或复杂操作需要看职责和并发时画。',
    },
    {
      name: '组件图',
      question: '组件如何封装实现并通过接口协作？',
      when: '需要划分可复用或可替换单元、明确接口契约时画。',
    },
    {
      name: '部署图',
      question: '对象或组件运行在哪些节点上，如何分布与通信？',
      when: '需要把对象设计落到进程、主机或运行环境时画。',
    },
  ]),

  phase('database', '数据库设计', '看数据本身的结构、约束和存储方式；没有数据库就不凑图。', [
    {
      name: 'ER 图（实体-关系图）',
      question: '实体、属性、关系、基数和参与约束是什么？',
      when: '逻辑数据建模、需要和业务方对齐数据关系时画。',
    },
    {
      name: '数据库表结构图',
      question: '有哪些表、列、类型、主外键、索引与约束，表之间怎么关联？',
      when: '进入物理库表设计或评审迁移脚本时画；与 ER 图区分逻辑模型与物理结构。',
    },
  ]),

  phase('maintenance', '测试/维护辅助', '用图定位路径、影响面和该补的测试；图不替代实际运行结果。', [
    {
      name: '控制流图',
      question: '测试覆盖了哪些基本块、判断和路径，哪里还没走到？',
      when: '做白盒测试、分支覆盖或定位异常路径时画。',
    },
    {
      name: '调用图',
      question: '入口会波及哪些函数或模块，改动影响面到哪里？',
      when: '回归选测、定位缺陷传播或评审跨模块改动时画。',
    },
    {
      name: '程序依赖图',
      question: '语句、数据与控制之间有哪些依赖，改动会影响谁？',
      when: '做程序切片、影响分析或排查数据流缺陷时画。',
    },
  ]),
]);

export const STAGE_NAMES = Object.freeze(['需求', '取卡', '建设', '审查', '已交付']);

export const STAGE_HINTS = Object.freeze({
  需求: '先把角色、目标与数据边界说清。',
  取卡: '通览六类，按任务选卡、选图。',
  建设: '从结构到行为、数据与测试逐步取用。',
  审查: '用测试/维护视角核对；同时复核建设阶段已选的图与实现是否一致。',
  已交付: '维护或后续改动时，按改动面选图。',
});

// 值只存阶段 id，返回时仍指向 PHASES 里的同一份图目录对象。
export const STAGE_PHASES = Object.freeze({
  需求: Object.freeze(['requirements']),
  取卡: Object.freeze(['requirements', 'architecture', 'detailed', 'oo', 'database', 'maintenance']),
  建设: Object.freeze(['architecture', 'detailed', 'oo', 'database', 'maintenance']),
  审查: Object.freeze(['maintenance']),
  已交付: Object.freeze(['maintenance']),
});

/** 按 id 或中文名称取一类；找不到返回 null。 */
export function getPhase(key) {
  if (typeof key !== 'string') return null;
  return PHASES.find((entry) => entry.id === key || entry.name === key) ?? null;
}

/** RoadBook 阶段 → 对应的图类对象数组；未知阶段返回 null。 */
export function phasesForStage(stage) {
  if (typeof stage !== 'string' || !Object.hasOwn(STAGE_PHASES, stage)) return null;
  return STAGE_PHASES[stage].map((id) => PHASES.find((entry) => entry.id === id));
}
