/**
 * 规则条件表达式语法解析器
 * 将 token 流转换为抽象语法树（AST），支持 AND/OR/NOT 逻辑与括号优先级
 */

import { Token, TokenType } from './tokenizer';

export enum AstNodeType {
  // 比较节点
  EQ = 'EQ',
  NE = 'NE',
  LT = 'LT',
  GT = 'GT',
  LTE = 'LTE',
  GTE = 'GTE',
  IN = 'IN',
  BETWEEN = 'BETWEEN',
  // 逻辑节点
  AND = 'AND',
  OR = 'OR',
  NOT = 'NOT',
  // 原子节点
  VARIABLE = 'VARIABLE',
  NUMBER = 'NUMBER',
  STRING = 'STRING',
}

export interface ComparisonNode {
  type: AstNodeType;
  operator: string;
  left: VariableNode | NumberNode | StringNode;
  right: VariableNode | NumberNode | StringNode | (VariableNode | NumberNode | StringNode)[];
}

export interface LogicalNode {
  type: AstNodeType.AND | AstNodeType.OR;
  operator: 'AND' | 'OR';
  left: AstNode;
  right: AstNode;
}

export interface NotNode {
  type: AstNodeType.NOT;
  operator: 'NOT';
  operand: AstNode;
}

export interface VariableNode {
  type: AstNodeType.VARIABLE;
  path: string;
}

export interface NumberNode {
  type: AstNodeType.NUMBER;
  value: number;
}

export interface StringNode {
  type: AstNodeType.STRING;
  value: string;
}

export type AstNode = ComparisonNode | LogicalNode | NotNode | VariableNode | NumberNode | StringNode;

export class ParserError extends Error {
  constructor(message: string, public position: number) {
    super(message);
    this.name = 'ParserError';
  }
}

/**
 * 递归下降解析器
 * 语法:
 *   expression  → logic_or
 *   logic_or    → logic_and (OR logic_and)*
 *   logic_and   → unary (AND unary)*
 *   unary       → NOT unary | comparison
 *   comparison  → primary (COMPARISON_OP primary)?
 *   primary     → VARIABLE | NUMBER | STRING | LPAREN expression RPAREN
 */
export class Parser {
  private pos = 0;
  private tokens: Token[] = [];

  parse(tokens: Token[]): AstNode {
    this.tokens = tokens;
    this.pos = 0;
    const node = this.parseExpression();
    this.consume(TokenType.EOF);
    return node;
  }

  private current(): Token {
    return this.tokens[this.pos] || { type: TokenType.EOF, value: '', position: -1 };
  }

  private advance(): Token {
    const token = this.current();
    if (token.type !== TokenType.EOF) {
      this.pos++;
    }
    return token;
  }

  private expect(type: TokenType, message?: string): Token {
    const token = this.current();
    if (token.type !== type) {
      throw new ParserError(message || `期望 ${type}，实际 ${token.type} (${token.value})`, token.position);
    }
    return this.advance();
  }

  private consume(type: TokenType): void {
    if (this.current().type === type) {
      this.advance();
    }
  }

  private parseExpression(): AstNode {
    return this.parseLogicOr();
  }

  private parseLogicOr(): AstNode {
    let left = this.parseLogicAnd();
    while (this.current().type === TokenType.LOGICAL && this.current().value.toUpperCase() === 'OR') {
      this.advance();
      const right = this.parseLogicAnd();
      left = { type: AstNodeType.OR, operator: 'OR', left, right } as LogicalNode;
    }
    return left;
  }

  private parseLogicAnd(): AstNode {
    let left = this.parseUnary();
    while (this.current().type === TokenType.LOGICAL && this.current().value.toUpperCase() === 'AND') {
      this.advance();
      const right = this.parseUnary();
      left = { type: AstNodeType.AND, operator: 'AND', left, right } as LogicalNode;
    }
    return left;
  }

  private parseUnary(): AstNode {
    if (this.current().type === TokenType.LOGICAL && this.current().value.toUpperCase() === 'NOT') {
      this.advance();
      const operand = this.parseUnary();
      return { type: AstNodeType.NOT, operator: 'NOT', operand } as NotNode;
    }
    return this.parseComparison();
  }

  private parseComparison(): AstNode {
    const left = this.parsePrimary();

    if (this.current().type === TokenType.COMPARISON) {
      const op = this.advance();
      let right: VariableNode | NumberNode | StringNode | (VariableNode | NumberNode | StringNode)[];

      if (op.value.toLowerCase() === 'in') {
        // IN: right 必须是括号包裹的列表
        this.expect(TokenType.LPAREN, "IN 操作符后需要 (");
        right = this.parseList();
        this.expect(TokenType.RPAREN, "IN 列表需要 )");
      } else if (op.value.toLowerCase() === 'between') {
        // BETWEEN: left AND right（left是左操作数，即变量；right[0]=下界，right[1]=上界）
        const lowerBound = this.parsePrimary();
        this.expect(TokenType.LOGICAL, "BETWEEN 需要 AND"); // consumes AND
        const upperBound = this.parsePrimary();
        right = [lowerBound as VariableNode | NumberNode | StringNode, upperBound as VariableNode | NumberNode | StringNode];
        return { type: AstNodeType.BETWEEN, operator: 'between', left, right } as ComparisonNode;
      } else {
        right = this.parsePrimary() as VariableNode | NumberNode | StringNode;
      }

      const nodeType = this.operatorToNodeType(op.value);
      return { type: nodeType, operator: op.value, left, right } as ComparisonNode;
    }

    return left;
  }

  private parseList(): (VariableNode | NumberNode | StringNode)[] {
    const items: (VariableNode | NumberNode | StringNode)[] = [];
    items.push(this.parsePrimary() as VariableNode | NumberNode | StringNode);
    while (this.current().type === TokenType.COMMA) {
      this.advance();
      items.push(this.parsePrimary() as VariableNode | NumberNode | StringNode);
    }
    return items;
  }

  private parsePrimary(): AstNode {
    const token = this.current();

    switch (token.type) {
      case TokenType.LPAREN: {
        this.advance();
        const node = this.parseExpression();
        this.expect(TokenType.RPAREN, "期望 )");
        return node;
      }
      case TokenType.VARIABLE: {
        this.advance();
        return { type: AstNodeType.VARIABLE, path: token.value } as VariableNode;
      }
      case TokenType.NUMBER: {
        this.advance();
        return { type: AstNodeType.NUMBER, value: parseFloat(token.value) } as NumberNode;
      }
      case TokenType.STRING: {
        this.advance();
        return { type: AstNodeType.STRING, value: token.value } as StringNode;
      }
      default:
        throw new ParserError(`期望原子表达式，实际 ${token.type} (${token.value})`, token.position);
    }
  }

  private operatorToNodeType(op: string): AstNodeType {
    const lower = op.toLowerCase();
    switch (lower) {
      case '==': return AstNodeType.EQ;
      case '!=': return AstNodeType.NE;
      case '<':  return AstNodeType.LT;
      case '>':  return AstNodeType.GT;
      case '<=': return AstNodeType.LTE;
      case '>=': return AstNodeType.GTE;
      case 'in': return AstNodeType.IN;
      case 'between': return AstNodeType.BETWEEN;
      default:
        throw new ParserError(`未知操作符: ${op}`, 0);
    }
  }
}

/**
 * 将 AST 还原为字符串（用于调试）
 */
export function astToString(node: AstNode): string {
  switch (node.type) {
    case AstNodeType.VARIABLE:
      return (node as VariableNode).path;
    case AstNodeType.NUMBER:
      return String((node as NumberNode).value);
    case AstNodeType.STRING:
      return `"${(node as StringNode).value}"`;
    case AstNodeType.EQ:
    case AstNodeType.NE:
    case AstNodeType.LT:
    case AstNodeType.GT:
    case AstNodeType.LTE:
    case AstNodeType.GTE: {
      const n = node as ComparisonNode;
      return `${astToString(n.left as AstNode)} ${n.operator} ${astToString(n.right as AstNode)}`;
    }
    case AstNodeType.IN: {
      const n = node as ComparisonNode;
      const list = (n.right as (VariableNode | NumberNode | StringNode)[]).map(astToString).join(', ');
      return `${astToString(n.left as AstNode)} IN (${list})`;
    }
    case AstNodeType.BETWEEN: {
      const n = node as ComparisonNode;
      const arr = n.right as (VariableNode | NumberNode | StringNode)[];
      return `${astToString(n.left as AstNode)} BETWEEN ${astToString(arr[0] as AstNode)} AND ${astToString(arr[1] as AstNode)}`;
    }
    case AstNodeType.AND:
    case AstNodeType.OR: {
      const n = node as LogicalNode;
      return `(${astToString(n.left)} ${n.operator} ${astToString(n.right)})`;
    }
    case AstNodeType.NOT: {
      const n = node as NotNode;
      return `NOT ${astToString(n.operand)}`;
    }
    default:
      return '';
  }
}

/**
 * 快速解析入口
 */
export function parse(tokens: Token[]): AstNode {
  const parser = new Parser();
  return parser.parse(tokens);
}