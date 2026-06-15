/**
 * 规则条件表达式词法分析器
 * 将 "order.drug_code == 'J01' AND patient.age > 60" 转换为 token 流
 */

export enum TokenType {
  // 字面量
  NUMBER = 'NUMBER',
  STRING = 'STRING',
  VARIABLE = 'VARIABLE',
  // 运算符
  COMPARISON = 'COMPARISON', // == != < > <= >= in between
  LOGICAL = 'LOGICAL',       // AND OR NOT
  // 分隔符
  LPAREN = 'LPAREN',
  RPAREN = 'RPAREN',
  COMMA = 'COMMA',
  // 辅助
  EOF = 'EOF',
  UNKNOWN = 'UNKNOWN',
}

export interface Token {
  type: TokenType;
  value: string;
  position: number; // 在原始字符串中的起始位置
}

const COMPARISON_OPS = ['==', '!=', '<=', '>=', '<', '>', 'in', 'between', 'IN', 'BETWEEN'];
const LOGICAL_OPS = ['AND', 'OR', 'NOT', 'and', 'or', 'not'];
const BOOLEAN_LITERALS = ['true', 'false', 'TRUE', 'FALSE'];

export class TokenizerError extends Error {
  constructor(message: string, public position: number) {
    super(message);
    this.name = 'TokenizerError';
  }
}

/**
 * 词法分析器：将条件表达式字符串转换为 token 序列
 */
export class Tokenizer {
  private pos = 0;
  private tokens: Token[] = [];
  private input: string = '';

  tokenize(input: string): Token[] {
    this.input = input;
    this.pos = 0;
    this.tokens = [];

    while (this.pos < this.input.length) {
      this.skipWhitespace();
      if (this.pos >= this.input.length) break;

      const ch = this.input[this.pos];

      if (ch === '(') {
        this.tokens.push({ type: TokenType.LPAREN, value: '(', position: this.pos });
        this.pos++;
      } else if (ch === ')') {
        this.tokens.push({ type: TokenType.RPAREN, value: ')', position: this.pos });
        this.pos++;
      } else if (ch === ',') {
        this.tokens.push({ type: TokenType.COMMA, value: ',', position: this.pos });
        this.pos++;
      } else if (ch === "'" || ch === '"') {
        this.readString(ch);
      } else if (this.isDigit(ch) || (ch === '-' && this.isDigit(this.peek(1)))) {
        this.readNumber();
      } else if (this.isAlpha(ch) || ch === '_') {
        this.readIdentifierOrVariable();
      } else {
        // 尝试匹配两字符比较运算符
        const twoChar = this.input.substring(this.pos, this.pos + 2);
        if (COMPARISON_OPS.includes(twoChar)) {
          this.tokens.push({ type: TokenType.COMPARISON, value: twoChar, position: this.pos });
          this.pos += 2;
        } else if (COMPARISON_OPS.includes(ch)) {
          this.tokens.push({ type: TokenType.COMPARISON, value: ch, position: this.pos });
          this.pos++;
        } else {
          throw new TokenizerError(`未知字符: '${ch}'`, this.pos);
        }
      }
    }

    this.tokens.push({ type: TokenType.EOF, value: '', position: this.pos });
    return this.tokens;
  }

  private skipWhitespace(): void {
    while (this.pos < this.input.length && /\s/.test(this.input[this.pos])) {
      this.pos++;
    }
  }

  private peek(offset: number): string {
    return this.input[this.pos + offset] || '';
  }

  private isDigit(ch: string): boolean {
    return /[0-9]/.test(ch);
  }

  private isAlpha(ch: string): boolean {
    return /[a-zA-Z_]/.test(ch);
  }

  private isAlphaNumeric(ch: string): boolean {
    return /[a-zA-Z0-9_]/.test(ch);
  }

  private readString(quote: string): void {
    const start = this.pos;
    this.pos++; // 跳过开头引号
    let value = '';
    while (this.pos < this.input.length) {
      const ch = this.input[this.pos];
      if (ch === quote) {
        this.pos++; // 跳过结束引号
        this.tokens.push({ type: TokenType.STRING, value, position: start });
        return;
      }
      if (ch === '\\' && this.pos + 1 < this.input.length) {
        // 转义字符
        value += this.input[this.pos + 1];
        this.pos += 2;
      } else {
        value += ch;
        this.pos++;
      }
    }
    throw new TokenizerError(`字符串未闭合: 以 ${quote } 开始`, start);
  }

  private readNumber(): void {
    const start = this.pos;
    let value = '';
    if (this.input[this.pos] === '-') {
      value += '-';
      this.pos++;
    }
    while (this.pos < this.input.length && this.isDigit(this.input[this.pos])) {
      value += this.input[this.pos];
      this.pos++;
    }
    // 小数部分
    if (this.input[this.pos] === '.') {
      value += '.';
      this.pos++;
      while (this.pos < this.input.length && this.isDigit(this.input[this.pos])) {
        value += this.input[this.pos];
        this.pos++;
      }
    }
    this.tokens.push({ type: TokenType.NUMBER, value, position: start });
  }

  private readIdentifierOrVariable(): void {
    const start = this.pos;
    let value = '';
    // 支持 variable.path.like 和 array[index] 语法
    while (this.pos < this.input.length &&
           (this.isAlphaNumeric(this.input[this.pos]) ||
            this.input[this.pos] === '.' ||
            this.input[this.pos] === '[' ||
            this.input[this.pos] === ']')) {
      value += this.input[this.pos];
      this.pos++;
    }

    // 判断是逻辑运算符还是变量/路径
    const lower = value.toLowerCase();
    if (LOGICAL_OPS.includes(value) || LOGICAL_OPS.includes(lower)) {
      this.tokens.push({ type: TokenType.LOGICAL, value, position: start });
    } else if (COMPARISON_OPS.includes(value) || COMPARISON_OPS.includes(lower)) {
      this.tokens.push({ type: TokenType.COMPARISON, value, position: start });
    } else if (BOOLEAN_LITERALS.includes(value)) {
      // true/false 作为字符串字面量处理（值分别为 "true" / "false"）
      this.tokens.push({ type: TokenType.STRING, value: lower, position: start });
    } else if (this.isVariablePath(value) && !['in', 'between', 'and', 'or', 'not'].includes(value.toLowerCase())) {
      this.tokens.push({ type: TokenType.VARIABLE, value, position: start });
    } else {
      throw new TokenizerError(`无效标识符: '${value}'`, start);
    }
  }

  /**
   * 判断是否为合法的变量路径
   * 合法的变量路径形如: order.drug_code、patient.age、order.items[0].code
   */
  private isVariablePath(value: string): boolean {
    if (!value.includes('.') && !value.includes('[') && !value.includes(']')) {
      return true; // 单个标识符也是合法的变量
    }
    // 验证每一段: 标识符或 [数字]
    const idPattern = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
    const bracketPattern = /^\[[0-9]+\]$/;
    // 简单按 . 和 [] 分割
    const parts = value.split(/\./).flatMap(part => {
      // 处理 items[0] 形式: 拆成 items 和 [0]
      const bracketMatch = part.match(/^([a-zA-Z_][a-zA-Z0-9_]*)(\[[0-9]+\])$/);
      if (bracketMatch) {
        return [bracketMatch[1], bracketMatch[2]];
      }
      return [part];
    });
    return parts.every(part => {
      if (!part) return false;
      return idPattern.test(part) || bracketPattern.test(part);
    });
  }
}

/**
 * 快速 tokenize 入口
 */
export function tokenize(input: string): Token[] {
  const tokenizer = new Tokenizer();
  return tokenizer.tokenize(input);
}