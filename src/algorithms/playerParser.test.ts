import { describe, expect, it } from 'vitest';
import { parsePlayerLines } from './playerParser';

describe('playerParser - 批量名单解析', () => {
  it('解析各种性别标记、种子标记，过滤空行与多余空白', () => {
    const raw = `

      张三   男   #1
      李四 (女) *2
      王五 [男] 种子3
      赵六 （女） S4
      孙七 【男】 s5
      周八 M
      吴九 m
      郑十 F
      王十一 f
      Alice (F) #6
      Bob [M] 7号种子
      Mike
      Frank S8
      Sam
      陈十二, 男, 种子9
      林十三#10

    `;

    const parsed = parsePlayerLines(raw);
    expect(parsed).toEqual([
      { name: '张三', gender: 'M', seed: 1 },
      { name: '李四', gender: 'F', seed: 2 },
      { name: '王五', gender: 'M', seed: 3 },
      { name: '赵六', gender: 'F', seed: 4 },
      { name: '孙七', gender: 'M', seed: 5 },
      { name: '周八', gender: 'M' },
      { name: '吴九', gender: 'M' },
      { name: '郑十', gender: 'F' },
      { name: '王十一', gender: 'F' },
      { name: 'Alice', gender: 'F', seed: 6 },
      { name: 'Bob', gender: 'M', seed: 7 },
      { name: 'Mike', gender: 'U' },
      { name: 'Frank', gender: 'U', seed: 8 },
      { name: 'Sam', gender: 'U' },
      { name: '陈十二', gender: 'M', seed: 9 },
      { name: '林十三', gender: 'U', seed: 10 },
    ]);
  });

  it('支持前置种子标记与空输入安全处理', () => {
    expect(parsePlayerLines('')).toEqual([]);
    expect(parsePlayerLines('   \n\t\n  ')).toEqual([]);

    const parsed = parsePlayerLines('#1 费德勒 (男)\nS2 小威 女');
    expect(parsed).toEqual([
      { name: '费德勒', gender: 'M', seed: 1 },
      { name: '小威', gender: 'F', seed: 2 },
    ]);
  });

  it('支持同一行 14 人群接龙序号拆分，完整保留中/英/日文及 Emoji', () => {
    const relay =
      '1.shuo 2.淼 3.千里 4.🍊 5.阿Xi 6.セシル🐎 7.Lee 8.IronMan 9.Wenshan 10.カン 11.初見 12.永杰 13.xwy 14.碎碎';

    const parsed = parsePlayerLines(relay);
    expect(parsed).toHaveLength(14);
    expect(parsed.map((p) => p.name)).toEqual([
      'shuo',
      '淼',
      '千里',
      '🍊',
      '阿Xi',
      'セシル🐎',
      'Lee',
      'IronMan',
      'Wenshan',
      'カン',
      '初見',
      '永杰',
      'xwy',
      '碎碎',
    ]);
    expect(parsed.every((p) => p.gender === 'U' && p.seed === undefined)).toBe(true);
  });

  it('兼容多种群接龙分隔符（1. / 1.  / 1、 / 1． / 1) / 1））及多行序号', () => {
    const raw =
      '1. 张三 男 #1 2、李四 女 #2 3．王五(男) 4)セシル🐎 5）🍊\n6. 赵六 *3\n7、孙七';

    const parsed = parsePlayerLines(raw);
    expect(parsed).toEqual([
      { name: '张三', gender: 'M', seed: 1 },
      { name: '李四', gender: 'F', seed: 2 },
      { name: '王五', gender: 'M' },
      { name: 'セシル🐎', gender: 'U' },
      { name: '🍊', gender: 'U' },
      { name: '赵六', gender: 'U', seed: 3 },
      { name: '孙七', gender: 'U' },
    ]);
  });

  it('防误切：不切开名字内自带数字（kobe24）、小数（3.5）及种子标记（#1）', () => {
    const raw = '1.kobe24 男 #1 2.张三 3.5 女 #2\nkobe24\nplayer99 #3';

    const parsed = parsePlayerLines(raw);
    expect(parsed).toEqual([
      { name: 'kobe24', gender: 'M', seed: 1 },
      { name: '张三 3.5', gender: 'F', seed: 2 },
      { name: 'kobe24', gender: 'U' },
      { name: 'player99', gender: 'U', seed: 3 },
    ]);
  });

  it('支持纯数字、数字加空格及单纯空格作为分隔符（1张三 2 李四3王五 赵六）', () => {
    expect(parsePlayerLines('1张三 2 李四3王五 赵六')).toEqual([
      { name: '张三', gender: 'U' },
      { name: '李四', gender: 'U' },
      { name: '王五', gender: 'U' },
      { name: '赵六', gender: 'U' },
    ]);

    // 全紧贴纯数字分隔与纯空格分隔
    expect(parsePlayerLines('1张三2李四3王五4赵六')).toEqual([
      { name: '张三', gender: 'U' },
      { name: '李四', gender: 'U' },
      { name: '王五', gender: 'U' },
      { name: '赵六', gender: 'U' },
    ]);

    expect(parsePlayerLines('张三 李四 王五 赵六')).toEqual([
      { name: '张三', gender: 'U' },
      { name: '李四', gender: 'U' },
      { name: '王五', gender: 'U' },
      { name: '赵六', gender: 'U' },
    ]);

    // 同行空格 + 性别 + 种子混合
    expect(parsePlayerLines('1张三 男 #1 2 李四 女 #2 王五')).toEqual([
      { name: '张三', gender: 'M', seed: 1 },
      { name: '李四', gender: 'F', seed: 2 },
      { name: '王五', gender: 'U' },
    ]);
  });
});
