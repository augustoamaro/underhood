import { parse } from "@babel/parser";
import * as t from "@babel/types";

export class InterpreterError extends Error {
  constructor(
    message: string,
    public line?: number,
  ) {
    super(message);
    this.name = "InterpreterError";
  }
}
/** Not a fault in the program: the visualizer's own limits. Never catchable. */
export class ToolLimitError extends InterpreterError {}
export function unsupported(node: t.Node, detail?: string): never {
  throw new ToolLimitError(
    `This syntax is not supported by the visualizer yet: ${detail ?? node.type}.`,
    node.loc?.start.line,
  );
}
const allowed = new Set([
  "File",
  "Program",
  "VariableDeclaration",
  "VariableDeclarator",
  "Identifier",
  "NumericLiteral",
  "StringLiteral",
  "TemplateLiteral",
  "TemplateElement",
  "ArrayExpression",
  "ObjectExpression",
  "ObjectProperty",
  "ObjectMethod",
  "ThisExpression",
  "SpreadElement",
  "RestElement",
  "ObjectPattern",
  "ArrayPattern",
  "BooleanLiteral",
  "NullLiteral",
  "BinaryExpression",
  "LogicalExpression",
  "UnaryExpression",
  "UpdateExpression",
  "AssignmentExpression",
  "ExpressionStatement",
  "BlockStatement",
  "EmptyStatement",
  "IfStatement",
  "WhileStatement",
  "DoWhileStatement",
  "ForStatement",
  "ForOfStatement",
  "BreakStatement",
  "ContinueStatement",
  "ConditionalExpression",
  "FunctionDeclaration",
  "FunctionExpression",
  "ArrowFunctionExpression",
  "AssignmentPattern",
  "CallExpression",
  "MemberExpression",
  "ReturnStatement",
  "ThrowStatement",
  "TryStatement",
  "CatchClause",
  "SwitchStatement",
  "SwitchCase",
  "TSTypeAnnotation",
  "TSNumberKeyword",
  "TSStringKeyword",
  "TSBooleanKeyword",
  "TSVoidKeyword",
  "TSUndefinedKeyword",
  "TSNullKeyword",
  "TSUnionType",
  "TSLiteralType",
  "TSParenthesizedType",
  "TSAsExpression",
  "TSTypeAssertion",
  "TSNonNullExpression",
]);
const binary = new Set([
  "+",
  "-",
  "*",
  "/",
  "%",
  "**",
  "<",
  "<=",
  ">",
  ">=",
  "===",
  "!==",
  "==",
  "!=",
]);
export function parseCode(code: string): t.File {
  if (code.length > 20_000)
    throw new InterpreterError(
      "This program is too large. Keep examples under 20,000 characters.",
    );
  let ast: t.File;
  try {
    ast = parse(code, {
      sourceType: "script",
      plugins: ["typescript"],
      errorRecovery: false,
    });
  } catch (error) {
    const e = error as Error & { loc?: { line: number } };
    throw new InterpreterError(e.message, e.loc?.line);
  }
  let count = 0;
  const validate = (node: t.Node, parent?: t.Node, depth = 0) => {
    if (++count > 4_000 || depth > 80)
      throw new InterpreterError(
        "This program is too complex. Try a smaller example.",
        node.loc?.start.line,
      );
    if (!allowed.has(node.type)) unsupported(node);
    if (
      t.isVariableDeclaration(node) &&
      !["let", "const", "var"].includes(node.kind)
    )
      unsupported(node, node.kind);
    if (
      t.isForOfStatement(node) &&
      (node.await ||
        !t.isVariableDeclaration(node.left) ||
        node.left.declarations.length !== 1 ||
        !t.isIdentifier(node.left.declarations[0].id))
    )
      unsupported(node, "for…of takes one new variable: for (const x of xs)");
    if (t.isCatchClause(node) && node.param && !t.isIdentifier(node.param))
      unsupported(node, "destructuring");
    if ((t.isBreakStatement(node) || t.isContinueStatement(node)) && node.label)
      unsupported(node, "labels");
    if (t.isVariableDeclaration(node) && node.declare)
      unsupported(node, "ambient declarations do not create runtime variables");
    if (t.isFunction(node)) {
      if (node.async || node.generator)
        unsupported(node, "async functions and generators");
      if (t.isFunctionDeclaration(node) && !node.id)
        unsupported(node, "a function declaration needs a name");
      if (t.isObjectMethod(node) && (node.kind !== "method" || node.computed))
        unsupported(node, "getters, setters and computed method names");
    }
    if (t.isBinaryExpression(node) && !binary.has(node.operator))
      unsupported(node, node.operator);
    if (
      t.isUnaryExpression(node) &&
      !["!", "+", "-", "typeof", "void"].includes(node.operator)
    )
      unsupported(node, node.operator);
    const place = (n: t.Node) =>
      t.isIdentifier(n) ||
      t.isMemberExpression(n) ||
      t.isArrayPattern(n) ||
      t.isObjectPattern(n);
    if (
      t.isAssignmentExpression(node) &&
      (!place(node.left) ||
        !["=", "+=", "-=", "*=", "/=", "%="].includes(node.operator))
    )
      unsupported(node);
    if (t.isUpdateExpression(node) && !place(node.argument)) unsupported(node);
    if (t.isArrayExpression(node) && node.elements.some((e) => !e))
      unsupported(node, "arrays with holes");
    if (
      t.isObjectProperty(node) &&
      !node.computed &&
      !(
        t.isIdentifier(node.key) ||
        t.isStringLiteral(node.key) ||
        t.isNumericLiteral(node.key)
      )
    )
      unsupported(node, "this kind of property key");
    if (
      t.isAssignmentExpression(node) &&
      !t.isIdentifier(node.left) &&
      !t.isMemberExpression(node.left) &&
      node.operator !== "="
    )
      unsupported(node, "only = can assign to a pattern");
    if (t.isMemberExpression(node)) {
      if (node.optional) unsupported(node, "optional chaining");
      if (t.isPrivateName(node.property)) unsupported(node, "private names");
      const called = t.isCallExpression(parent) && parent.callee === node;
      const consoleLog =
        !node.computed &&
        t.isIdentifier(node.object, { name: "console" }) &&
        t.isIdentifier(node.property, { name: "log" });
      // No native method ever runs: a call names a method the interpreter
      // models itself, and a computed name could not be checked up front.
      if (
        called &&
        !consoleLog &&
        (node.computed || !t.isIdentifier(node.property))
      )
        unsupported(
          node,
          "a method is called by its plain name, like xs.push(1)",
        );
    }
    if (
      t.isIdentifier(node) &&
      node.name === "console" &&
      !(t.isMemberExpression(parent) && parent.object === node)
    )
      unsupported(node, "console is reserved for console.log");
    for (const key of t.VISITOR_KEYS[node.type] ?? []) {
      const child = (node as unknown as Record<string, unknown>)[key];
      if (Array.isArray(child))
        child.forEach((n) => {
          if (n && typeof n === "object" && "type" in n)
            validate(n as t.Node, node, depth + 1);
        });
      else if (child && typeof child === "object" && "type" in child)
        validate(child as t.Node, node, depth + 1);
    }
  };
  validate(ast);
  // A call must name something the program itself declares. Nothing from the
  // host is reachable anyway, but a typo or a browser API deserves a clear
  // message up front, even inside a branch that never runs.
  const declared = new Set<string>([
    "Number",
    "String",
    "parseInt",
    "parseFloat",
    "prompt",
  ]);
  const callable = new Set([
    "Identifier",
    "CallExpression",
    "FunctionExpression",
    "ArrowFunctionExpression",
    "MemberExpression",
    "TSAsExpression",
    "TSNonNullExpression",
  ]);
  const each = (node: t.Node, visit: (node: t.Node) => void) => {
    visit(node);
    for (const key of t.VISITOR_KEYS[node.type] ?? []) {
      const child = (node as unknown as Record<string, unknown>)[key];
      for (const n of Array.isArray(child) ? child : [child])
        if (n && typeof n === "object" && "type" in n) each(n as t.Node, visit);
    }
  };
  each(ast, (node) => {
    if (t.isVariableDeclarator(node))
      for (const name of Object.keys(t.getBindingIdentifiers(node.id)))
        declared.add(name);
    if (t.isCatchClause(node) && t.isIdentifier(node.param))
      declared.add(node.param.name);
    if (t.isFunction(node)) {
      if ("id" in node && node.id) declared.add(node.id.name);
      for (const param of node.params)
        for (const name of Object.keys(t.getBindingIdentifiers(param)))
          declared.add(name);
    }
  });
  each(ast, (node) => {
    if (!t.isCallExpression(node)) return;
    if (!callable.has(node.callee.type))
      unsupported(node, "only names and function expressions can be called");
    if (t.isIdentifier(node.callee) && !declared.has(node.callee.name))
      unsupported(
        node,
        `call to ${node.callee.name}: nothing with that name is defined in this program`,
      );
  });
  return ast;
}
