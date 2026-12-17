import type {
  MapUiText,
  OpeningUiText,
  PanelUiText,
  ResumeUiText,
  SiteContent,
  TopBarUiText,
} from './types';

/**
 * 全站唯一内容数据源。
 * 所有展示文案只在本文件出现；布局文件不得写入任何文案。
 */
export const content: SiteContent = {
  intro: {
    mapLabel: '入口告示',
    title: '关于我与求职意向',
    name: '罗镇雷',
    targetRole: 'AI 应用开发实习生 / Python 后端开发实习生',
    availability: '2027 年 1 月中旬起（实习 3–6 个月，每周 4–5 天）',
    preferredCities: '广州、西安（深圳、成都备选）',
    tagline: 'AI 应用与 Python 后端开发者——不只调通 Demo，更擅长用确定性工程和自动化测试把想法做实。',
    education: {
      school: '西安邮电大学',
      major: '网络工程',
      degree: '本科',
      period: '2024.09–2028.06',
      englishLevel: 'CET-4',
      mainCourses: '数据结构、计算机网络、操作系统、数据库原理',
    },
  },

  projectA: {
    mapLabel: 'PersonaReply',
    title: 'PersonaReply（Android 端侧多模态智能回复助手）',
    period: '2026.08–至今',
    role: '个人独立开发 · 全链路架构与落地',
    techTags: [
      'Kotlin',
      'Android SDK',
      'Jetpack Compose',
      '多模态大模型 API',
      'HTTP',
      'JUnit',
      'ADB',
    ],
    summary: '面向微信聊天的手机端 AI 助手，一键识别聊天界面生成贴合个人语气的回复，越用越懂个人风格并支持防误触自动填入。',
    highlights: [
      '放弃易丢画面信息的纯文字 OCR，改用截图压缩直传多模态大模型；用原生 HTTP 对接 OpenAI 兼容接口，实现超时控制、防重取消与图像指纹缓存；搭建个人风格记忆库（口癖、禁词与改写偏好）过滤“AI 味”套话，配合防误触自动填充完成闭环。',
      '编写 216 项 JVM 单元测试（215 项默认通过），并自建 18 道脱敏考题的离线评测工具，结合规则与大模型打分持续迭代回复质量。',
      '非 Android 科班跨栈落地，通过“只读排查 → 抽离独立模块秒测 → 拆小任务锁红线 → 真机问题沉淀单测”四步法管住 AI 不跑偏。',
    ],
    metrics: [
      { label: '回复格式有效率', value: '85.7% → 100%' },
      { label: '禁词泄露率', value: '14.3% → 0%' },
      { label: 'AI 套话比例', value: '35.7% → 0%' },
      {
        label: '缓存抗干扰命中',
        value: '100%',
        note: '新消息 0% 误判；216 项单测 + 18 道脱敏考题',
      },
    ],
    showcase: [],
  },

  projectB: {
    mapLabel: '5G 数字孪生',
    title: '无线接入网数字孪生智能优化与仿真验证平台',
    period: '2026.09–至今',
    role: '开源二次开发 · 架构重构与核心开发',
    openSource: {
      upstreamName: '',
      license: '',
      contributionNote: '基于开源仿真基线完成多目标优化环境升级、受控优化 Agent 后端架构重构、React 审批工作台与全栈自动化回归测试',
    },
    techTags: [
      'Python',
      'FastAPI',
      'Pydantic',
      'PyTorch (PPO)',
      'SimPy',
      'TreeSHAP',
      'Isolation Forest',
      'React',
      'pytest',
    ],
    summary: '面向 5G 网络优化的全栈仿真验证平台，支持动态功率控制、高优 QoS 调度与小区退化故障仿真，让研发人员用自然语言安全调参并完成多策略对比与全过程回放。',
    highlights: [
      '用 FastAPI + Pydantic 搭建大模型调参后端与 5 步受控优化 Agent（目标解析、实验规划、成对仿真、基于 TreeSHAP 归因与 Isolation Forest 异常检测的自迭代、人工审批门控），严格校验输出并拦截超时异常，配合配置哈希、防重锁与文件安全写入确保模型无权直操仿真且全程可追溯。',
      '升级多目标仿真与小区退化场景，锁定 PPO 策略仅做推理并开展 32 组随机种子成对盲测与显著性检验，明确策略适用边界。',
      '搭建覆盖接口、审批流与策略对比的前后端自动化回归体系并配合浏览器全流程实测；通过核对推理次数、代码扫描与人工复核日志防“假通过”，排查修复数据绕过主链路、随机种子失效、统计口径混用等 4 类实验失真问题。',
    ],
    metrics: [
      {
        label: '故障场景 32 种子成对盲测胜率',
        value: '100%',
        note: '对比增强规则策略',
      },
      { label: '后端自动化回归', value: '1,446 项', note: 'pytest 全通过' },
      { label: '前端自动化测试', value: '105 项', note: '0 告警' },
      {
        label: '防假通过审计',
        value: '4 类',
        note: '定位修复实验失真隐藏问题',
      },
    ],
    showcase: [],
  },

  skills: {
    mapLabel: 'AI 工程方法',
    title: '专业技能与 AI 工程方法',
    skillGroups: [
      {
        groupName: '后端与工程',
        tags: ['Python', 'FastAPI', 'Pydantic', 'REST API', 'SQL 基础', 'Git', 'Linux'],
      },
      {
        groupName: 'AI 应用开发',
        tags: ['大模型与多模态 API 集成', 'Prompt 设计', '输出校验与安全拦截', '记忆管理', '自动化效果评测'],
      },
      {
        groupName: 'AI 研发协同',
        tags: ['ChatGPT (Codex)', 'Gemini', 'OpenCode', 'DeepSeek', 'Qwen（需求拆解、代码审查与自动化验收）'],
      },
      {
        groupName: '跨栈与算法',
        tags: ['PyTorch（PPO 推理与评估）', 'React', 'Kotlin & Android（端侧开发与单元测试）'],
      },
    ],
    methods: [
      {
        title: '先只读排查，锁死边界',
        body: '改代码前先让 AI 只读梳理风险，跨栈开发先用接口契约锁死模块边界。',
      },
      {
        title: '拆小任务，写死红线',
        body: '拒绝长对话大包大揽，把需求切成可审查的小步提交，防止改新坏旧。',
      },
      {
        title: '抽离逻辑，本地秒测',
        body: '把核心业务从重环境抽离为独立可测模块，实现不连重设备的秒级验证。',
      },
      {
        title: '回归沉淀，防假通过',
        body: '把真机和联调踩坑全部沉淀为自动化用例，配合代码扫描与日志复核确保测试真实有效。',
      },
    ],
  },

  honors: {
    mapLabel: '竞赛荣誉',
    title: '竞赛与荣誉',
    honors: [
      { name: '全国大学生数学建模竞赛', level: '省级一等奖', date: '2026.11' },
      {
        name: '中国高校计算机大赛·网络技术挑战赛（C4）',
        level: '西北赛区二等奖',
        date: '2026.07',
      },
    ],
    footnote: '竞赛分工与完整信息见 PDF 简历。',
  },

  contact: {
    mapLabel: '联系与简历',
    title: '联系方式与 PDF 简历',
    phone: '15578826412',
    email: '2125799674@qq.com',
    githubUrl: 'https://github.com/lvlvl412',
    pdfPath: './罗镇雷-AI应用开发实习生-简历.pdf',
    pdfDownloadName: '罗镇雷-AI应用开发实习生-简历.pdf',
  },
};

/** 文字版简历页的全部界面文案，避免在渲染代码中硬编码中文。 */
export const resumeUiText: ResumeUiText = {
  pixelArtCredit: '像素美术素材：Sunnyside World by Daniel Diggle',
  sections: {
    projects: '项目经历',
  },
  quickActions: {
    jumpToContact: '跳至联系方式',
    previewPdf: '在线预览 PDF',
  },
  introFields: {
    targetRole: '目标岗位',
    availability: '到岗时间',
    preferredCities: '意向城市',
    education: '教育背景',
  },
  educationFields: {
    school: '学校',
    major: '专业',
    degree: '学历',
    period: '时间',
    englishLevel: '英语水平',
    mainCourses: '主修课程',
  },
  projectFields: {
    period: '时间',
    role: '角色定位',
    techTags: '技术栈',
    summary: '概述',
    highlights: '核心要点',
    metrics: '量化指标',
    openSource: '开源来源',
    upstream: '原项目',
    license: '许可证',
  },
  skills: {
    groups: '技能分组',
    methods: '如何管住 AI 不跑偏',
  },
  honors: {
    level: '等级',
    date: '时间',
  },
  contact: {
    phone: '手机',
    email: '邮箱',
    github: 'GitHub',
    reveal: '点击显示',
    copy: '一键复制',
    copied: '已复制',
    previewPdf: '在线预览简历',
    downloadPdf: '下载 PDF 简历',
  },
};

/** 像素互动地图界面文案，避免在场景逻辑中硬编码中文。 */
export const mapUiText: MapUiText = {
  mapAriaLabel: '像素互动地图',
  plazaAriaLabel: '返回中央广场',
};

/** 像素风内容弹窗界面文案，避免在弹窗组件中硬编码中文。 */
export const panelUiText: PanelUiText = {
  closeLabel: '关闭面板',
};

/** 开场欢迎层界面文案，避免在欢迎层组件中硬编码中文。 */
export const openingUiText: OpeningUiText = {
  dialogAriaLabel: '欢迎进入个人展示页',
  hint: '点击地图建筑即可探索各板块，右上角随时可切换文字版或打开 PDF。',
  enterInteractive: '进入互动场景',
  viewTextResume: '直接看文字版简历',
};

/** 右上角常驻切换栏界面文案，避免在顶栏组件中硬编码中文。 */
export const topBarUiText: TopBarUiText = {
  navAriaLabel: '浏览模式与简历快捷栏',
  toTextResume: '文字版简历',
  toInteractiveMap: '返回互动场景',
  pdfResume: 'PDF 简历',
};
