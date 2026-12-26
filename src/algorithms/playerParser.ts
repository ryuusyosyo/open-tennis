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
 * 将单行文本按群接龙序号前缀切分为多个待解析片段：
 * - 识别位于行首或空白符后的序号前缀：1. / 1.  / 1、 / 1． / 1) / 1）
 * - 防误切：不切开名字内自带数字（如 kobe24）、小数（如 3.5）或种子标记（如 #1）
 * - 若不含序号前缀，则原样返回该行
 */
function splitRelayEntries(normalizedLine: string): string[] {
  const markerRegex = /(?:^|(?<=\s))\d+(?:\.(?!\d)|[、．)）])\s*/g;
  const matches = Array.from(normalizedLine.matchAll(markerRegex));

  if (matches.length === 0) {
    return [normalizedLine];
  }

  const entries: string[] = [];
  const firstStart = matches[0].index ?? 0;
  if (firstStart > 0) {
    const leading = normalizedLine.slice(0, firstStart).trim();
    if (leading) {
      entries.push(leading);
    }
  }

  for (let i = 0; i < matches.length; i++) {
    const current = matches[i];
    const contentStart = (current.index ?? 0) + current[0].length;
    const contentEnd =
      i + 1 < matches.length
        ? (matches[i + 1].index ?? normalizedLine.length)
        : normalizedLine.length;
    const segment = normalizedLine.slice(contentStart, contentEnd).trim();
    if (segment) {
      entries.push(segment);
    }
  }

  return entries;
}

/**
 * 批量解析粘贴的选手名单：
 * - 支持每行一人，或直接粘贴带序号（1. / 1.  / 1、 / 1． / 1) / 1））的群接龙名单
 * - 支持姓名（含中/英/日文及 Emoji）、性别（男/M/m/(男)/[男]/（男）/【男】、女/F/f/(女)/[女]/（女）/【女】）
 * - 支持种子顺位（#1 / *2 / 种子1 / 1号种子 / S1 / s1）
 * - 自动过滤空行与多余空白
 */
export function parsePlayerLines(rawText: string): ParsedPlayerInput[] {
  if (!rawText) {
    return [];
  }

  const rawLines = rawText.split(/\r?\n/);
  const candidateLines: string[] = [];
  for (const rawLine of rawLines) {
    const normalized = rawLine.replace(/\u3000/g, ' ').trim();
    if (!normalized) {
      continue;
    }
    candidateLines.push(...splitRelayEntries(normalized));
  }

  const results: ParsedPlayerInput[] = [];

  for (const candidate of candidateLines) {
    let line = candidate.trim();
    if (!line) {
      continue;
    }

    let gender: Gender = 'U';
    let seed: number | undefined;

    // 1. 提取括号内的性别标记，例如 (男)、（女）、[M]、【F】
    line = line.replace(
      /[(（[【]\s*(男|女|male|female|m|f)\s*[)）\]】]/gi,
      (_match, gToken: string) => {
        const parsed = normalizeGenderToken(gToken);
        if (parsed && gender === 'U') {
          gender = parsed;
        }
        return ' ';
      }
    );

    // 2. 提取括号内的种子标记，例如 (种子1)、[#2]、(S3)
    line = line.replace(
      /[(（[【]\s*(?:种子\s*|#|s|\*)(\d+)\s*[)）\]】]/gi,
      (_match, numStr: string) => {
        const num = Number.parseInt(numStr, 10);
        if (Number.isInteger(num) && num >= 1 && seed === undefined) {
          seed = num;
        }
        return ' ';
      }
    );

    // 3. 提取中文种子格式：种子1 / 种子 2 / 1号种子
    line = line.replace(/种子\s*(\d+)/g, (_match, numStr: string) => {
      const num = Number.parseInt(numStr, 10);
      if (Number.isInteger(num) && num >= 1 && seed === undefined) {
        seed = num;
      }
      return ' ';
    });

    line = line.replace(/(\d+)\s*号种子/g, (_match, numStr: string) => {
      const num = Number.parseInt(numStr, 10);
      if (Number.isInteger(num) && num >= 1 && seed === undefined) {
        seed = num;
      }
      return ' ';
    });

    // 4. 提取 #1 / *2 格式（支持紧跟中文姓名，如 张三#1）
    line = line.replace(
      /(^|[\s,，\t/／\u4e00-\u9fa5])([#*])(\d+)(?=$|[\s,，\t/／])/g,
      (_match, prefix: string, _sym: string, numStr: string) => {
        const num = Number.parseInt(numStr, 10);
        if (Number.isInteger(num) && num >= 1 && seed === undefined) {
          seed = num;
        }
        return prefix === '' || /[\s,，\t/／]/.test(prefix) ? ' ' : `${prefix} `;
      }
    );

    // 5. 提取独立 token 中的 S1/s1 种子以及独立性别标记（男/女/M/F）
    const tokens = line
      .split(/[\s,，\t/／]+/)
      .map((t) => t.trim())
      .filter((t) => t.length > 0);

    const remaining: string[] = [];

    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i];

      // 独立的 S1 / s2 种子标记
      const sMatch = /^[Ss](\d+)$/.exec(token);
      if (sMatch && seed === undefined && tokens.length > 1) {
        const num = Number.parseInt(sMatch[1], 10);
        if (Number.isInteger(num) && num >= 1) {
          seed = num;
          continue;
        }
      }

      remaining.push(token);
    }

    // 从后往前检查独立性别 token，确保至少保留一个姓名 token
    if (gender === 'U' && remaining.length > 1) {
      for (let i = remaining.length - 1; i >= 0; i--) {
        const parsed = normalizeGenderToken(remaining[i]);
        if (parsed) {
          gender = parsed;
          remaining.splice(i, 1);
          break;
        }
      }
    }

    const name = remaining.join(' ').trim();
    if (!name) {
      continue;
    }

    const item: ParsedPlayerInput =
      seed !== undefined ? { name, gender, seed } : { name, gender };
    results.push(item);
  }

  return results;
}
