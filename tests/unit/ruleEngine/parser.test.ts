/**
 * 规则解析器单元测试
 */

const { tokenize, TokenType } = require('../../../src/server/services/ruleEngine/tokenizer');
const { Parser, ParserError, AstNodeType, astToString } = require('../../../src/server/services/ruleEngine/parser');

function parseExpr(expr) {
  const tokens = tokenize(expr);
  const parser = new Parser();
  return parser.parse(tokens);
}

describe('Parser', () => {
  describe('原子表达式', () => {
    it('解析字符串字面量', () => {
      const node = parseExpr("'J01'");
      expect(node.type).toBe(AstNodeType.STRING);
      expect(node.value).toBe('J01');
    });

    it('解析数字字面量', () => {
      const node = parseExpr('60');
      expect(node.type).toBe(AstNodeType.NUMBER);
      expect(node.value).toBe(60);
    });

    it('解析负数', () => {
      const node = parseExpr('-5');
      expect(node.type).toBe(AstNodeType.NUMBER);
      expect(node.value).toBe(-5);
    });

    it('解析变量路径', () => {
      const node = parseExpr('order.drug_code');
      expect(node.type).toBe(AstNodeType.VARIABLE);
      expect(node.path).toBe('order.drug_code');
    });

    it('解析带索引的变量路径', () => {
      const node = parseExpr('order.items[0].code');
      expect(node.type).toBe(AstNodeType.VARIABLE);
      expect(node.path).toBe('order.items[0].code');
    });
  });

  describe('比较运算符', () => {
    it('解析 == 比较', () => {
      const node = parseExpr("order.drug_code == 'J01'");
      expect(node.type).toBe(AstNodeType.EQ);
      expect(node.operator).toBe('==');
      expect(node.left.path).toBe('order.drug_code');
      expect(node.right.value).toBe('J01');
    });

    it('解析 != 比较', () => {
      const node = parseExpr('patient.age != 18');
      expect(node.type).toBe(AstNodeType.NE);
    });

    it('解析 < 比较', () => {
      const node = parseExpr('patient.age < 60');
      expect(node.type).toBe(AstNodeType.LT);
    });

    it('解析 > 比较', () => {
      const node = parseExpr('order.amount > 1000');
      expect(node.type).toBe(AstNodeType.GT);
    });

    it('解析 <= 比较', () => {
      const node = parseExpr('patient.age <= 65');
      expect(node.type).toBe(AstNodeType.LTE);
    });

    it('解析 >= 比较', () => {
      const node = parseExpr('patient.age >= 60');
      expect(node.type).toBe(AstNodeType.GTE);
    });

    it('解析 IN 操作符', () => {
      const node = parseExpr("order.drug_code IN ('J01', 'J02')");
      expect(node.type).toBe(AstNodeType.IN);
      expect(node.left.path).toBe('order.drug_code');
      expect(node.right.length).toBe(2);
    });

    it('解析 BETWEEN 操作符', () => {
      const node = parseExpr('patient.age BETWEEN 18 AND 65');
      expect(node.type).toBe(AstNodeType.BETWEEN);
      expect(node.left.path).toBe('patient.age');
      expect(node.right.length).toBe(2);
      expect(node.right[0].value).toBe(18);
      expect(node.right[1].value).toBe(65);
    });
  });

  describe('逻辑运算符', () => {
    it('解析 AND 逻辑', () => {
      const node = parseExpr("order.drug_code == 'J01' AND patient.age > 60");
      expect(node.type).toBe(AstNodeType.AND);
      expect(node.left.type).toBe(AstNodeType.EQ);
      expect(node.right.type).toBe(AstNodeType.GT);
    });

    it('解析 OR 逻辑', () => {
      const node = parseExpr("order.drug_code == 'J01' OR order.drug_code == 'J02'");
      expect(node.type).toBe(AstNodeType.OR);
    });

    it('解析 NOT 逻辑', () => {
      const node = parseExpr("NOT order.drug_code == 'J01'");
      expect(node.type).toBe(AstNodeType.NOT);
      expect(node.operand.type).toBe(AstNodeType.EQ);
    });

    it('解析括号改变优先级', () => {
      const node = parseExpr("order.drug_code == 'J01' AND (patient.age > 60 OR patient.age < 18)");
      expect(node.type).toBe(AstNodeType.AND);
      expect(node.right.type).toBe(AstNodeType.OR);
    });

    it('解析双重 NOT', () => {
      const node = parseExpr('NOT NOT patient.age > 60');
      expect(node.type).toBe(AstNodeType.NOT);
      expect(node.operand.type).toBe(AstNodeType.NOT);
    });
  });

  describe('括号与优先级', () => {
    it('括号内表达式', () => {
      const node = parseExpr('(patient.age > 60)');
      expect(node.type).toBe(AstNodeType.GT);
    });

    it('复杂嵌套括号', () => {
      const node = parseExpr('((patient.age > 60))');
      expect(node.type).toBe(AstNodeType.GT);
    });

    it('括号内逻辑组合', () => {
      const node = parseExpr('(patient.age > 60 AND order.amount > 100)');
      expect(node.type).toBe(AstNodeType.AND);
    });
  });

  describe('astToString 还原', () => {
    it('还原简单比较', () => {
      const node = parseExpr("order.drug_code == 'J01'");
      const str = astToString(node);
      expect(str).toContain('order.drug_code');
      expect(str).toContain('==');
      expect(str).toContain('J01');
    });

    it('还原 AND 表达式', () => {
      const node = parseExpr("order.drug_code == 'J01' AND patient.age > 60");
      expect(astToString(node)).toContain('AND');
    });

    it('还原带括号表达式', () => {
      const node = parseExpr("order.drug_code == 'J01' AND (patient.age > 60)");
      expect(astToString(node)).toContain('AND');
    });

    it('还原 NOT 表达式', () => {
      const node = parseExpr("NOT order.drug_code == 'J01'");
      const str = astToString(node);
      expect(str).toContain('NOT');
      expect(str).toContain('order.drug_code');
    });
  });

  describe('错误处理', () => {
    it('缺少右括号抛出错误', () => {
      let threw = false;
      try { parseExpr('(patient.age > 60'); } catch { threw = true; }
      expect(threw).toBe(true);
    });

    it('IN 操作符后需要括号', () => {
      // IN 操作符后必须跟左括号，否则解析失败
      let threw = false;
      try { parseExpr("order.drug_code IN 'J01'"); } catch (e) { threw = true; }
      expect(threw).toBe(true);
    });

    it('空表达式抛出错误', () => {
      let threw = false;
      try { parseExpr(''); } catch { threw = true; }
      expect(threw).toBe(true);
    });
  });
});