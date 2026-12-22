import { z } from "zod";
import {
  channels,
  kind,
  destination,
  type Destination,
  type Channel,
} from "./model";

export const guidance: Record<Channel, string> = {
  Blog: "核对中、英、葡三语标题与摘要，检查正文配图、封面说明和发布日期。",
  微信公众号: "检查封面裁切、作者署名和原文链接，发送手机预览后再群发。",
  视频号: "检查竖屏封面、前几秒画面、字幕和音乐授权，确认视频简介。",
  Instagram: "核对首图、轮播顺序、文案中的账号标记和话题标签。",
  LinkedIn: "确认以正确的主页身份发布，检查开头两行、提及对象和链接预览。",
  X: "核对帖文长度、配图说明和链接。如为串帖，检查回复顺序。",
  小红书: "确认封面标题在信息流中可读，核对图片顺序、正文和话题。",
};
const entryLink = z
  .string()
  .trim()
  .max(500)
  .refine((value) => {
    if (!value) return true;
    try {
      const u = new URL(value);
      return (
        value.startsWith("https://") &&
        !u.username &&
        !u.password &&
        !u.search &&
        !u.hash &&
        !/[\s\\]/.test(value)
      );
    } catch {
      return false;
    }
  }, "请填写不含账号密码、参数或片段的 HTTPS 地址");
export const settings = z
  .object({
    enabled: z.boolean(),
    account: z.string().trim().max(100),
    owner: z.string().trim().max(80),
    url: entryLink,
    portal: entryLink.default(""),
    instructions: z.string().trim().max(1600).default(""),
    time: z.string().regex(/^$|^([01]\d|2[0-3]):[0-5]\d$/, "请选择有效的时间"),
    note: z.string().trim().max(300),
    checklist: z.string().trim().max(1000),
  })
  .strict();
export const settingUpdate = z
  .object({
    channel: destination,
    version: z.number().int().min(0).max(2147483646),
    data: settings,
  })
  .strict()
  .refine(
    (v) => v.channel === kind(v.channel) || !!v.data.account,
    "新账号需要填写名称",
  );
export type SettingUpdate = z.infer<typeof settingUpdate>;
export type Profile = { version: number; data: SettingUpdate["data"] };
export type Profiles = Record<Destination, Profile>;
export function defaults(channel: Destination): Profile {
  const platform = kind(channel);
  const preset = platform === channel ? directory[platform] : undefined;
  return {
    version: 0,
    data: {
      enabled: true,
      account: preset?.name ?? "",
      owner: "",
      url: preset?.home ?? "",
      portal: "",
      instructions: "",
      time: "",
      note: "",
      checklist: guidance[platform],
    },
  };
}
export function defaultProfiles(): Profiles {
  return Object.fromEntries(
    channels.map((channel) => [channel, defaults(channel)]),
  ) as Profiles;
}
export function accounts(profiles: Profiles) {
  const keys = Object.keys(profiles) as Destination[];
  return channels.flatMap((type) => keys.filter((key) => kind(key) === type));
}
export function displayName(key: Destination, profiles: Profiles) {
  const account = profiles[key]?.data.account;
  return account
    ? kind(key) + " · " + account
    : key === kind(key)
      ? key
      : kind(key) + " · 账号不可用";
}
export const directory: Record<
  Channel,
  { name?: string; home?: string; portal?: string; fit: string; how: string }
> = {
  Blog: {
    name: "Prompthon.io",
    home: "https://prompthon.io/zh-Hans/blog",
    fit: "深度文章、教程和需要长期引用的多语内容。",
    how: "用团队账号进入工作室，打开文章的「发布管理」，选择官网 Blog。补齐三语、发布日期并审阅，确认后发布。",
  },
  微信公众号: {
    name: "Prompthon Community",
    portal: "https://mp.weixin.qq.com/",
    fit: "中文长文、专题解读、社群活动通知和回顾。",
    how: "进入公众平台，用有权限的微信扫码并确认公众号名称。新建图文，粘贴排版好的正文，上传封面。手机预览并确认群发后，复制文章链接回工作室登记。",
  },
  视频号: {
    portal: "https://channels.weixin.qq.com/",
    fit: "竖屏短视频、产品演示、访谈片段和活动花絮。",
    how: "打开视频号助手，用运营者微信扫码，核对视频号。上传视频，设置封面和简介，预览后发布，再把公开链接登记到工作室。",
  },
  Instagram: {
    name: "@prompthon.io",
    home: "https://www.instagram.com/prompthon.io/",
    portal: "https://www.instagram.com/",
    fit: "视觉故事、轮播图解、现场照片和短视频。",
    how: "登录 Instagram，切换到目标账号。创建帖子或 Reel，选择素材，填写说明并分享。打开已发布内容，复制链接回工作室登记。",
  },
  LinkedIn: {
    name: "Prompthon",
    home: "https://www.linkedin.com/company/prompthon",
    portal: "https://www.linkedin.com/feed/",
    fit: "行业观点、团队成果、合作案例和职业活动。",
    how: "登录有主页权限的 LinkedIn 账号，进入目标主页，核对发帖身份。添加正文、配图或链接，预览并发布后，将帖子链接登记到工作室。",
  },
  X: {
    name: "@prompthon_io",
    home: "https://x.com/prompthon_io",
    portal: "https://x.com/compose/post",
    fit: "即时消息、简短观点、活动提醒和系列串帖。",
    how: "登录 X，确认当前账号。写好短帖或按顺序添加串帖，检查链接后发布。复制首帖链接回工作室登记。",
  },
  小红书: {
    portal: "https://creator.xiaohongshu.com/",
    fit: "实用攻略、图文笔记、体验分享和活动打卡。",
    how: "登录创作服务平台，确认账号后选择图文或视频笔记。上传素材，补充标题、正文和话题，预览发布。待笔记公开后复制链接登记。",
  },
};
export function guide(key: Destination, data: Profile["data"]) {
  const type = kind(key);
  return {
    fit: directory[type].fit,
    portal: data.portal || directory[type].portal || "",
    how:
      data.instructions ||
      (type === "Blog" && key !== "Blog"
        ? "从发布入口登录该站点后台，创建文章并预览。手动发布后，将文章的公开链接登记到工作室。"
        : directory[type].how),
  };
}
