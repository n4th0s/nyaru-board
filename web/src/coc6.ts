// クトゥルフ神話TRPG 6版のルールに沿った計算

export const STATS = ["STR", "CON", "POW", "DEX", "APP", "SIZ", "INT", "EDU"] as const;
export type Stat = (typeof STATS)[number];

export const STAT_LABELS: Record<Stat, string> = {
  STR: "STR 筋力",
  CON: "CON 体力",
  POW: "POW 精神力",
  DEX: "DEX 敏捷性",
  APP: "APP 外見",
  SIZ: "SIZ 体格",
  INT: "INT 知性",
  EDU: "EDU 教育",
};

export const STATUSES = ["現役", "負傷", "一時的狂気", "不定の狂気", "ロスト"] as const;

export function damageBonus(str: number, siz: number): string {
  const sum = str + siz;
  if (!sum) return "-";
  if (sum <= 12) return "-1D6";
  if (sum <= 16) return "-1D4";
  if (sum <= 24) return "0";
  if (sum <= 32) return "+1D4";
  if (sum <= 40) return "+1D6";
  // 41以上は16ごとに+1D6
  return `+${2 + Math.floor((sum - 41) / 16)}D6`;
}

export function derived(s: Partial<Record<Stat, number>>) {
  const v = (k: Stat) => Number(s[k]) || 0;
  return {
    hp: Math.ceil((v("CON") + v("SIZ")) / 2),
    mp: v("POW"),
    san: v("POW") * 5,
    luck: v("POW") * 5,
    idea: v("INT") * 5,
    know: v("EDU") * 5,
    db: damageBonus(v("STR"), v("SIZ")),
    jobPoints: v("EDU") * 20,
    hobbyPoints: v("INT") * 10,
  };
}

// 6版の代表的な技能と初期値（新規作成時の雛形）
export const DEFAULT_SKILLS: [string, number][] = [
  ["回避", 0], // DEX×2 で上書き
  ["キック", 25],
  ["組み付き", 25],
  ["こぶし", 50],
  ["頭突き", 10],
  ["投擲", 25],
  ["拳銃", 20],
  ["応急手当", 30],
  ["鍵開け", 1],
  ["隠す", 15],
  ["隠れる", 10],
  ["聞き耳", 25],
  ["忍び歩き", 10],
  ["写真術", 10],
  ["精神分析", 1],
  ["追跡", 10],
  ["登攀", 40],
  ["図書館", 25],
  ["目星", 25],
  ["運転", 20],
  ["機械修理", 20],
  ["重機械操作", 1],
  ["乗馬", 5],
  ["水泳", 25],
  ["製作", 5],
  ["操縦", 1],
  ["跳躍", 25],
  ["電気修理", 10],
  ["ナビゲート", 10],
  ["変装", 1],
  ["言いくるめ", 5],
  ["信用", 15],
  ["説得", 15],
  ["値切り", 5],
  ["母国語", 0], // EDU×5 で上書き
  ["医学", 5],
  ["オカルト", 5],
  ["化学", 1],
  ["クトゥルフ神話", 0],
  ["芸術", 5],
  ["経理", 10],
  ["考古学", 1],
  ["コンピューター", 1],
  ["心理学", 5],
  ["人類学", 1],
  ["生物学", 1],
  ["地質学", 1],
  ["電子工学", 1],
  ["天文学", 1],
  ["博物学", 10],
  ["物理学", 1],
  ["法律", 5],
  ["薬学", 1],
  ["歴史", 20],
];
