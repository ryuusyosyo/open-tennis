import type { Gender, ParsedPlayerInput } from '../types/tournament';

function normalizeGenderToken(token: string): Gender | null {
  const lower = token.trim().toLowerCase();
  if (lower === '男' || lower === 'm' || lower === 'male') {
    return 'M';
  }
  if (lower === '女' || lower === 'f' || lower === 'female') {
    return 'F';
  }
  return null;
}

/**
 * 预处理单行文本：
 * - 统一全角空格
 * - 规范化括号内性别/种子标记及紧贴姓名的 #1 / *2 / 种子1 / 1号种子，确保不被拆碎
 * - 识别群接龙序号前缀（1. / 1.  / 1、 / 1． / 1) / 1））与纯数字分隔符（1张三 / 2 李四 / 李四3王五）并转为换行切分
 * - 保护名字内自带数字（如 kobe24、player99）、小数（如 3.5）与种子标记（#1 / *2 / S1 / 种子3 / 7号种子）
 */
function preprocessRawLine(rawLine: string): string[] {
  let text = rawLine.replace(/\u3000/g, ' ').trim();
  if (!text) return [];

  // 1. 压缩括号内性别标记中的空格并在两侧补空格：( 男 ) -> " (男) "
  text = text.replace(
    /[(（[【]\s*(男|女|male|female|m|f)\s*[)）\]】]/gi,
    (_m, g: string) => ` (${g.trim()}) `
  );

  // 2. 压缩括号内种子标记并在两侧补空格：[ #2 ] / (种子1) / (S3) -> " #2 "
  text = text.replace(
    /[(（[【]\s*(?:种子\s*|#|s|\*)(\d+)\s*[)）\]】]/gi,
    (_m, num: string) => ` #${num} `
  );

  // 3. 规范化中文种子标记，去除内部空格并在两侧补空格
  text = text.replace(/种子\s*(\d+)/g, (_m, num: string) => ` 种子${num} `);
  text = text.replace(/(\d+)\s*号种子/g, (_m, num: string) => ` ${num}号种子 `);

  // 4. 规范化紧贴中文/昵称后的 #1 / *2 种子标记（如 林十三#10 -> 林十三 #10）
  text = text.replace(
    /(^|[\s,，\t/／\u4e00-\u9fa5\u3040-\u30ff])([#*])(\d+)(?=$|[\s,，\t/／])/g,
    (_m, prefix: string, sym: string, num: string) => {
      if (prefix === '' || /[\s,，\t/／]/.test(prefix)) {
        return ` ${sym}${num} `;
      }
      return `${prefix} ${sym}${num} `;
    }
  );

  // 5. 切分带标点序号前缀：1. / 1.  / 1、 / 1． / 1) / 1）（不误切 3.5 小数）
  text = text.replace(/(?:^|(?<=\s))\d+(?:\.(?!\d)|[、．)）])\s*/g, '\n');

  // 6. 切分位于行首或空白后的纯数字序号（如 "1张三"、"2 李四"），保护小数 3.5 与 "7号种子"
  text = text.replace(
    /(?:^|(?<=\s))\d+(?!\.\d|号种子)(?=\s|$|[^\d\s.、．)）])/g,
    '\n'
  );

  // 7. 切分夹在中日文或 Emoji 名字中间的纯数字分隔符（如 "李四3王五" -> "李四\n王五"），
  //    同时保护 "种子3"、"7号种子" 以及英文+数字昵称（如 "kobe24"）
  text = text.replace(
    /(?<!种子)(?<=[\u4e00-\u9fa5\u3040-\u30ff\p{Extended_Pictographic}])\d+(?!号种子)(?=[A-Za-z\u4e00-\u9fa5\u3040-\u30ff\p{Extended_Pictographic}])/gu,
    '\n'
  );

  return text
    .split('\n')
    .map((seg) => seg.trim())
    .filter((seg) => seg.length > 0);
}

interface ParsedSeedOrGender {
  kind: 'gender' | 'seed' | 'decimal' | 'ordinal' | 'name';
  gender?: Gender;
  seed?: number;
  text: string;
}

function classifyToken(token: string, totalTokens: number): ParsedSeedOrGender {
  // 括号性别标记（已在预处理归一化为 (xxx)）
  const bracketGender = /^\((男|女|male|female|m|f)\)$/i.exec(token);
  if (bracketGender) {
    const g = normalizeGenderToken(bracketGender[1]);
    if (g) return { kind: 'gender', gender: g, text: token };
  }

  // 种子标记：#1 / *2 / 种子3 / 7号种子
  const hashSeed = /^[#*](\d+)$/.exec(token);
  if (hashSeed) {
    const num = Number.parseInt(hashSeed[1], 10);
    if (Number.isInteger(num) && num >= 1) {
      return { kind: 'seed', seed: num, text: token };
    }
  }

  const cnSeed1 = /^种子(\d+)$/.exec(token);
  if (cnSeed1) {
    const num = Number.parseInt(cnSeed1[1], 10);
    if (Number.isInteger(num) && num >= 1) {
      return { kind: 'seed', seed: num, text: token };
    }
  }

  const cnSeed2 = /^(\d+)号种子$/.exec(token);
  if (cnSeed2) {
    const num = Number.parseInt(cnSeed2[1], 10);
    if (Number.isInteger(num) && num >= 1) {
      return { kind: 'seed', seed: num, text: token };
    }
  }

  // 独立的 S1 / s2 种子标记（至少存在其他 token 时识别为种子）
  const sSeed = /^[Ss](\d+)$/.exec(token);
  if (sSeed && totalTokens > 1) {
    const num = Number.parseInt(sSeed[1], 10);
    if (Number.isInteger(num) && num >= 1) {
      return { kind: 'seed', seed: num, text: token };
    }
  }

  // 独立性别标记（至少存在其他 token 时识别为性别）
  if (totalTokens > 1) {
    const g = normalizeGenderToken(token);
    if (g) return { kind: 'gender', gender: g, text: token };
  }

  // 小数（如 NTRP 3.5）归属前一名选手
  if (/^\d+\.\d+$/.test(token)) {
    return { kind: 'decimal', text: token };
  }

  // 独立纯数字（序号残留）视为分隔符
  if (/^\d+$/.test(token)) {
    return { kind: 'ordinal', text: token };
  }

  return { kind: 'name', text: token };
}

/**
 * 批量解析粘贴的选手名单：
 * - 支持每行一人、空格分隔、带标点群接龙（1. / 1、 / 1）等）及纯数字分隔（如 "1张三 2 李四3王五 赵六"）
 * - 支持姓名（含中/英/日文及 Emoji）、性别（男/M/m/(男)/[男]等）与种子顺位（#1/*2/种子1/1号种子/S1）
 * - 自动过滤空行与多余空白
 */
export function parsePlayerLines(rawText: string): ParsedPlayerInput[] {
  if (!rawText) {
    return [];
  }

  const rawLines = rawText.split(/\r?\n/);
  const segments: string[] = [];
  for (const rawLine of rawLines) {
    segments.push(...preprocessRawLine(rawLine));
  }

  const results: ParsedPlayerInput[] = [];

  for (const segment of segments) {
    const rawTokens = segment
      .split(/[\s,，\t/／]+/)
      .map((t) => t.trim())
      .filter((t) => t.length > 0);

    if (rawTokens.length === 0) continue;

    const classified = rawTokens.map((t) => classifyToken(t, rawTokens.length));

    let current: ParsedPlayerInput | null = null;
    let pendingGender: Gender = 'U';
    let pendingSeed: number | undefined;

    const flushCurrent = () => {
      if (current && current.name.trim()) {
        results.push(current);
      }
      current = null;
    };

    for (const item of classified) {
      if (item.kind === 'ordinal') {
        flushCurrent();
        continue;
      }

      if (item.kind === 'gender' && item.gender) {
        if (current && current.gender === 'U') {
          current.gender = item.gender;
        } else if (!current && pendingGender === 'U') {
          pendingGender = item.gender;
        }
        continue;
      }

      if (item.kind === 'seed' && item.seed !== undefined) {
        if (current && current.seed === undefined) {
          current.seed = item.seed;
        } else if (!current && pendingSeed === undefined) {
          pendingSeed = item.seed;
        }
        continue;
      }

      if (item.kind === 'decimal') {
        if (current) {
          current.name = `${current.name} ${item.text}`;
        }
        continue;
      }

      // item.kind === 'name'：空格分隔的每个独立姓名 token 开启一名新选手
      if (current) {
        flushCurrent();
      }
      const nextPlayer: ParsedPlayerInput =
        pendingSeed !== undefined
          ? { name: item.text, gender: pendingGender, seed: pendingSeed }
          : { name: item.text, gender: pendingGender };
      current = nextPlayer;
      pendingGender = 'U';
      pendingSeed = undefined;
    }

    flushCurrent();
  }

  return results;
}
