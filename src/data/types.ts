/**
 * 全局类型定义：内容数据（content.ts）与布局数据（layouts/*.ts）共用。
 *
 * 职责边界：
 * - content.ts 只放展示文案；
 * - layouts/*.ts 只放逻辑尺寸、坐标与路径点，不含任何文案。
 */

/** 统一的建筑分区 ID —— 六个分区的唯一标识。 */
export type BuildingId =
  | 'intro'
  | 'projectA'
  | 'projectB'
  | 'skills'
  | 'honors'
  | 'contact';

/** 每个分区都必须同时具备的「双标题」字段。 */
export interface BuildingTitles {
  /** 4–8 字地图建筑短招牌，避免手机竖屏下重叠。 */
  mapLabel: string;
  /** 面板内展示的完整标题。 */
  title: string;
}

/* ------------------------------------------------------------------ */
/* 面板模板 1：求职意向卡（intro）                                     */
/* ------------------------------------------------------------------ */

/** 教育背景。 */
export interface Education {
  /** 学校 */
  school: string;
  /** 专业 */
  major: string;
  /** 学历 */
  degree: string;
  /** 就读时间 */
  period: string;
  /** 英语水平 */
  englishLevel: string;
  /** 主修课程 */
  mainCourses: string;
}

/** intro 面板数据。 */
export interface IntroPanel extends BuildingTitles {
  /** 姓名 */
  name: string;
  /** 目标岗位 */
  targetRole: string;
  /** 到岗时间 */
  availability: string;
  /** 意向城市 */
  preferredCities: string;
  /** 一句话定位 */
  tagline: string;
  /** 教育背景 */
  education: Education;
}

/* ------------------------------------------------------------------ */
/* 面板模板 2：项目卡（projectA / projectB 共用）                      */
/* ------------------------------------------------------------------ */

/** 开源来源说明；上游名为空时前端不展示仓库与许可证。 */
export interface OpenSourceSource {
  /** 原项目名 */
  upstreamName: string;
  /** 许可证 */
  license: string;
  /** 个人负责范围说明 */
  contributionNote: string;
}

/** 量化指标。 */
export interface Metric {
  /** 指标名称 */
  label: string;
  /** 指标数值（含箭头等原始表述） */
  value: string;
  /** 补充说明 */
  note?: string;
}

/** 展示区条目占位：步骤 1 仅定义形状，第一版 showcase 为空数组。 */
export interface ShowcaseItem {
  /** 展示形式 */
  kind: 'image' | 'video' | 'link' | 'text';
  /** 资源地址（占位，可缺省） */
  src?: string;
  /** 说明文字（占位，可缺省） */
  caption?: string;
}

/** 项目卡面板数据，projectA 与 projectB 共用。 */
export interface ProjectPanel extends BuildingTitles {
  /** 时间段（完整标题中已含项目名，此处仅时间） */
  period: string;
  /** 角色定位 */
  role: string;
  /** 开源来源说明，可选；仅 upstreamName 与 license 非空时展示来源信息。 */
  openSource?: OpenSourceSource;
  /** 技术标签数组 */
  techTags: string[];
  /** 一句话概述 */
  summary: string;
  /** 3 条核心要点 */
  highlights: string[];
  /** 量化指标数组 */
  metrics: Metric[];
  /** 展示区占位字段，第一版为空数组 */
  showcase: ShowcaseItem[];
}

/* ------------------------------------------------------------------ */
/* 面板模板 3：技能卡（skills）                                        */
/* ------------------------------------------------------------------ */

/** 技能分组：分组名 + 标签数组。 */
export interface SkillGroup {
  /** 分组名 */
  groupName: string;
  /** 标签数组 */
  tags: string[];
}

/** 工程方法短文：标题 + 正文。 */
export interface MethodArticle {
  /** 标题 */
  title: string;
  /** 正文 */
  body: string;
}

/** skills 面板数据。 */
export interface SkillsPanel extends BuildingTitles {
  /** 技能分组数组 */
  skillGroups: SkillGroup[];
  /** 工程方法短文数组（如何管住 AI 不跑偏） */
  methods: MethodArticle[];
}

/* ------------------------------------------------------------------ */
/* 面板模板 4：荣誉卡（honors）                                        */
/* ------------------------------------------------------------------ */

/** 单条奖项。 */
export interface Honor {
  /** 名称 */
  name: string;
  /** 等级 */
  level: string;
  /** 时间 */
  date: string;
}

/** honors 面板数据。 */
export interface HonorsPanel extends BuildingTitles {
  /** 奖项数组 */
  honors: Honor[];
  /** 底部附注 */
  footnote: string;
}

/* ------------------------------------------------------------------ */
/* 面板模板 5：联系卡（contact）                                       */
/* ------------------------------------------------------------------ */

/** contact 面板数据；手机号与邮箱支持点击后显示与一键复制。 */
export interface ContactPanel extends BuildingTitles {
  /** 手机号 */
  phone: string;
  /** 邮箱 */
  email: string;
  /** GitHub 主页 URL */
  githubUrl: string;
  /** PDF 简历文件路径 */
  pdfPath: string;
  /** PDF 下载文件名 */
  pdfDownloadName: string;
}

/* ------------------------------------------------------------------ */
/* 统一内容容器                                                        */
/* ------------------------------------------------------------------ */

/** 六个分区 → 对应面板模板的映射。 */
export interface SectionPanelMap {
  intro: IntroPanel;
  projectA: ProjectPanel;
  projectB: ProjectPanel;
  skills: SkillsPanel;
  honors: HonorsPanel;
  contact: ContactPanel;
}

/** 全站唯一内容数据源的结构。 */
export type SiteContent = SectionPanelMap;

/* ------------------------------------------------------------------ */
/* 文字版简历界面文案                                                  */
/* ------------------------------------------------------------------ */

/** 文字版简历页用到的全部界面文案，统一收口在 content.ts。 */
export interface ResumeUiText {
  pixelArtCredit: string;
  /** 分区标题 */
  sections: {
    /** 项目经历分区标题 */
    projects: string;
  };
  /** 顶部快捷操作 */
  quickActions: {
    /** 跳至联系方式 */
    jumpToContact: string;
    /** 在线预览 PDF */
    previewPdf: string;
  };
  /** 顶部名片的字段标签 */
  introFields: {
    targetRole: string;
    availability: string;
    preferredCities: string;
    education: string;
  };
  /** 教育背景的字段标签 */
  educationFields: {
    school: string;
    major: string;
    degree: string;
    period: string;
    englishLevel: string;
    mainCourses: string;
  };
  /** 项目卡的字段标签 */
  projectFields: {
    period: string;
    role: string;
    techTags: string;
    summary: string;
    highlights: string;
    metrics: string;
    openSource: string;
    upstream: string;
    license: string;
  };
  /** 技能区的区块标签 */
  skills: {
    groups: string;
    methods: string;
  };
  /** 荣誉区的字段标签 */
  honors: {
    level: string;
    date: string;
  };
  /** 联系区的字段标签与按钮文案 */
  contact: {
    phone: string;
    email: string;
    github: string;
    /** 点击显示 */
    reveal: string;
    /** 一键复制 */
    copy: string;
    /** 已复制 */
    copied: string;
    /** 在线预览简历 */
    previewPdf: string;
    /** 下载 PDF 简历 */
    downloadPdf: string;
  };
}

/* ------------------------------------------------------------------ */
/* 互动地图界面文案                                                    */
/* ------------------------------------------------------------------ */

/** 像素互动地图用到的界面文案，统一收口在 content.ts。 */
export interface MapUiText {
  /** 地图视口无障碍标签 */
  mapAriaLabel: string;
  /** 中央广场无障碍标签 */
  plazaAriaLabel: string;
}

/* ------------------------------------------------------------------ */
/* 像素风内容弹窗界面文案                                              */
/* ------------------------------------------------------------------ */

/** 像素风内容弹窗用到的界面文案，统一收口在 content.ts。 */
export interface PanelUiText {
  /** 关闭按钮的无障碍标签 */
  closeLabel: string;
}

/* ------------------------------------------------------------------ */
/* 开场欢迎层与右上角常驻栏界面文案                                    */
/* ------------------------------------------------------------------ */

/** 开场欢迎层用到的界面文案，统一收口在 content.ts。 */
export interface OpeningUiText {
  /** 开场弹窗的无障碍标签 */
  dialogAriaLabel: string;
  /** 极简一行操作提示 */
  hint: string;
  /** 主按钮：进入互动场景 */
  enterInteractive: string;
  /** 次按钮：直接看文字版简历 */
  viewTextResume: string;
}

/** 右上角常驻切换栏用到的界面文案，统一收口在 content.ts。 */
export interface TopBarUiText {
  /** 导航栏的无障碍标签 */
  navAriaLabel: string;
  /** 互动模式下切换至文字版简历的按钮文字 */
  toTextResume: string;
  /** 文字模式下返回互动场景的按钮文字 */
  toInteractiveMap: string;
  /** PDF 快捷入口按钮文字 */
  pdfResume: string;
}

/* ------------------------------------------------------------------ */
/* 布局数据结构                                                        */
/* ------------------------------------------------------------------ */

/** 逻辑坐标点。布局文件中的 x / y 单位统一为「逻辑像素 px」。 */
export interface Point {
  /** 逻辑像素 px */
  x: number;
  /** 逻辑像素 px */
  y: number;
}

/** 逻辑网格矩形区域（单位：tile，1 tile = 16 逻辑像素）。 */
export interface GridRect {
  /** 左上角列号（tile） */
  gridX: number;
  /** 左上角行号（tile） */
  gridY: number;
  /** 宽度（tile） */
  gridWidth: number;
  /** 高度（tile） */
  gridHeight: number;
}

/**
 * 单个建筑的逻辑占位与停靠点数据（不含任何文案）。
 *
 * 单位约定：
 * - gridX / gridY / gridWidth / gridHeight 的单位是 tile（1 tile = tileSize = 16 逻辑像素）；
 * - doorPoint 的单位是逻辑像素 px。
 */
export interface BuildingLayout extends GridRect {
  /** 门前停靠点（逻辑像素 px，必须位于可通行道路或广场格内） */
  doorPoint: Point;
}

/** 一份布局配置（横版 / 竖版各一份）。 */
export interface LayoutConfig {
  /** 布局模式 */
  mode: 'landscape' | 'portrait';
  /** 逻辑网格基准尺寸，固定 16px，不随布局变化 */
  tileSize: 16;
  /** 逻辑网格宽度（列数） */
  gridWidth: number;
  /** 逻辑网格高度（行数） */
  gridHeight: number;
  /** 顶部安全区（px）：竖版预留 52，横版 0 或 16 */
  topSafeAreaPx: number;
  /** 中央广场占位区域（tile），与 roads 共同构成唯一可通行区域 */
  plaza: GridRect;
  /** 道路网格区域列表（tile），与 plaza 共同构成唯一可通行区域 */
  roads: GridRect[];
  /** 中央广场出生点，单位是逻辑像素 px（非百分比） */
  spawnPoint: Point;
  /** 按 BuildingId 映射的建筑布局，严禁写入任何文案 */
  buildings: Record<BuildingId, BuildingLayout>;
}
