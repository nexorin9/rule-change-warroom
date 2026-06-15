import { describe, it, expect } from '@jest/globals';
import { tokenize, Tokenizer, TokenType, TokenizerError } from '../../../src/server/services/ruleEngine/tokenizer';

describe('Tokenizer', () => {
  describe('基本类型', () => {
    it('解析变量路径', () => {
      const tokens = tokenize('order.drug_code');
      expect(tokens).toHaveLength(2); // VARIABLE + EOF
      expect(tokens[0].type).toBe(TokenType.VARIABLE);
      expect(tokens[0].value).toBe('order.drug_code');
    });

    it('解析数字字面量', () => {
      const tokens = tokenize('60');
      expect(tokens[0].type).toBe(TokenType.NUMBER);
      expect(tokens[0].value).toBe('60');
    });

    it('解析负数', () => {
      const tokens = tokenize('-5');
      expect(tokens[0].type).toBe(TokenType.NUMBER);
      expect(tokens[0].value).toBe('-5');
    });

    it('解析小数', () => {
      const tokens = tokenize('3.14');
      expect(tokens[0].type).toBe(TokenType.NUMBER);
      expect(tokens[0].value).toBe('3.14');
    });

    it('解析单引号字符串', () => {
      const tokens = tokenize("'J01'");
      expect(tokens[0].type).toBe(TokenType.STRING);
      expect(tokens[0].value).toBe('J01');
    });

    it('解析双引号字符串', () => {
      const tokens = tokenize('"hello"');
      expect(tokens[0].type).toBe(TokenType.STRING);
      expect(tokens[0].value).toBe('hello');
    });
  });

  describe('比较运算符', () => {
    it('解析 ==', () => {
      const tokens = tokenize('==');
      expect(tokens[0].type).toBe(TokenType.COMPARISON);
      expect(tokens[0].value).toBe('==');
    });

    it('解析 !=', () => {
      const tokens = tokenize('!=');
      expect(tokens[0].type).toBe(TokenType.COMPARISON);
    });

    it('解析 <、>、<=、>=', () => {
      for (const op of ['<', '>', '<=', '>=']) {
        const tokens = tokenize(op);
        expect(tokens[0].type).toBe(TokenType.COMPARISON);
        expect(tokens[0].value).toBe(op);
      }
    });
  });

  describe('逻辑运算符', () => {
    it('解析 AND', () => {
      const tokens = tokenize('AND');
      expect(tokens[0].type).toBe(TokenType.LOGICAL);
      expect(tokens[0].value).toBe('AND');
    });

    it('解析 OR', () => {
      const tokens = tokenize('OR');
      expect(tokens[0].type).toBe(TokenType.LOGICAL);
    });

    it('解析 NOT', () => {
      const tokens = tokenize('NOT');
      expect(tokens[0].type).toBe(TokenType.LOGICAL);
    });

    it('支持小写 and/or/not', () => {
      const tokens = tokenize('and or not');
      expect(tokens.filter(t => t.type === TokenType.LOGICAL)).toHaveLength(3);
    });
  });

  describe('括号与逗号', () => {
    it('解析括号', () => {
      const tokens = tokenize('()');
      expect(tokens[0].type).toBe(TokenType.LPAREN);
      expect(tokens[1].type).toBe(TokenType.RPAREN);
    });

    it('解析逗号', () => {
      const tokens = tokenize(',');
      expect(tokens[0].type).toBe(TokenType.COMMA);
    });
  });

  describe('完整表达式', () => {
    it('解析简单条件', () => {
      const tokens = tokenize("order.drug_code == 'J01'");
      expect(tokens.filter(t => t.type !== TokenType.EOF)).toHaveLength(3);
      expect(tokens[0]).toMatchObject({ type: TokenType.VARIABLE, value: 'order.drug_code' });
      expect(tokens[1]).toMatchObject({ type: TokenType.COMPARISON, value: '==' });
      expect(tokens[2]).toMatchObject({ type: TokenType.STRING, value: 'J01' });
    });

    it('解析 AND 表达式', () => {
      const tokens = tokenize("order.drug_code == 'J01' AND patient.age > 60");
      const vars = tokens.filter(t => t.type === TokenType.VARIABLE);
      expect(vars).toHaveLength(2);
      expect(vars[0].value).toBe('order.drug_code');
      expect(vars[1].value).toBe('patient.age');
    });

    it('解析嵌套括号', () => {
      const tokens = tokenize('(order.drug_code)');
      expect(tokens[0].type).toBe(TokenType.LPAREN);
      expect(tokens[1]).toMatchObject({ type: TokenType.VARIABLE, value: 'order.drug_code' });
      expect(tokens[2].type).toBe(TokenType.RPAREN);
    });

    it('解析带转义字符的字符串', () => {
      const tokens = tokenize("'it\\'s ok'");
      expect(tokens[0].type).toBe(TokenType.STRING);
      expect(tokens[0].value).toBe("it's ok");
    });
  });

  describe('数组下标路径', () => {
    it('解析 order.items[0].code', () => {
      const tokens = tokenize('order.items[0].code');
      expect(tokens[0]).toMatchObject({ type: TokenType.VARIABLE, value: 'order.items[0].code' });
    });
  });

  describe('错误处理', () => {
    it('未闭合字符串抛出错误', () => {
      expect(() => tokenize("'unclosed")).toThrow(TokenizerError);
    });

    it('未知字符抛出错误', () => {
      expect(() => tokenize('@invalid')).toThrow(TokenizerError);
    });

    it('错误包含位置信息', () => {
      try {
        tokenize('$test');
      } catch (e) {
        expect(e).toBeInstanceOf(TokenizerError);
        expect((e as TokenizerError).position).toBeGreaterThanOrEqual(0);
      }
    });
  });

  describe('EOF token', () => {
    it('添加 EOF token', () => {
      const tokens = tokenize('a');
      expect(tokens[tokens.length - 1].type).toBe(TokenType.EOF);
    });
  });

  describe('position 字段', () => {
    it('记录 token 位置', () => {
      const tokens = tokenize('order.drug_code == 10');
      const varToken = tokens.find(t => t.type === TokenType.VARIABLE)!;
      expect(varToken.position).toBe(0);
      const numToken = tokens.find(t => t.type === TokenType.NUMBER)!;
      expect(numToken.position).toBeGreaterThan(0);
    });
  });
});