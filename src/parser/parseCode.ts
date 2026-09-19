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
export function unsupported(node: t.Node, detail?: string): never {
  throw new InterpreterError(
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
  "BreakStatement",
  "ContinueStatement",
  "ConditionalExpression",
  "FunctionDeclaration",
  "CallExpression",
  "MemberExpression",
  "ReturnStatement",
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
  const names = new Set<string>();
  const collect = (node: t.Node) => {
    if (t.isFunctionDeclaration(node) && node.id) names.add(node.id.name);
    for (const key of t.VISITOR_KEYS[node.type] ?? []) {
      const child = (node as unknown as Record<string, unknown>)[key];
      if (Array.isArray(child))
        child.forEach((n) => {
          if (n && typeof n === "object" && "type" in n) collect(n as t.Node);
        });
      else if (child && typeof child === "object" && "type" in child)
        collect(child as t.Node);
    }
  };
  // Validate depth before collecting names; do not recurse into arbitrary metadata.
  const validate = (node: t.Node, parent?: t.Node, depth = 0) => {
    if (++count > 4_000 || depth > 80)
      throw new InterpreterError(
        "This program is too complex. Try a smaller example.",
        node.loc?.start.line,
      );
    if (!allowed.has(node.type)) unsupported(node);
    if (t.isVariableDeclaration(node) && !["let", "const"].includes(node.kind))
      unsupported(node, "use let or const instead of var");
    if ((t.isBreakStatement(node) || t.isContinueStatement(node)) && node.label)
      unsupported(node, "labels");
    if (t.isVariableDeclaration(node) && node.declare)
      unsupported(node, "ambient declarations do not create runtime variables");
    if (t.isVariableDeclarator(node) && !t.isIdentifier(node.id))
      unsupported(node, "destructuring");
    if (
      t.isFunctionDeclaration(node) &&
      (node.async ||
        node.generator ||
        !node.id ||
        node.params.some((p) => !t.isIdentifier(p)))
    )
      unsupported(
        node,
        "only named, synchronous functions with simple parameters are supported",
      );
    if (t.isBinaryExpression(node) && !binary.has(node.operator))
      unsupported(node, node.operator);
    if (
      t.isUnaryExpression(node) &&
      !["!", "+", "-", "typeof", "void"].includes(node.operator)
    )
      unsupported(node, node.operator);
    if (
      t.isAssignmentExpression(node) &&
      (!t.isIdentifier(node.left) ||
        !["=", "+=", "-=", "*=", "/=", "%="].includes(node.operator))
    )
      unsupported(node);
    if (t.isUpdateExpression(node) && !t.isIdentifier(node.argument))
      unsupported(node);
    if (t.isMemberExpression(node)) {
      if (!(
        t.isCallExpression(parent) &&
        parent.callee === node &&
        !node.computed &&
        t.isIdentifier(node.object, { name: "console" }) &&
        t.isIdentifier(node.property, { name: "log" })
      ))
        unsupported(
          node,
          "only console.log is available; browser and object access are disabled",
        );
    }
    if (
      t.isCallExpression(node) &&
      !t.isIdentifier(node.callee) &&
      !t.isMemberExpression(node.callee)
    )
      unsupported(node, "only calls to named functions are supported");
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
  collect(ast);
  const checkCalls = (node: t.Node) => {
    if (
      t.isCallExpression(node) &&
      t.isIdentifier(node.callee) &&
      !["Number", "prompt"].includes(node.callee.name) &&
      !names.has(node.callee.name)
    )
      unsupported(
        node,
        `call to ${node.callee.name} — define a function first`,
      );
    for (const key of t.VISITOR_KEYS[node.type] ?? []) {
      const child = (node as unknown as Record<string, unknown>)[key];
      if (Array.isArray(child))
        child.forEach((n) => {
          if (n && typeof n === "object" && "type" in n)
            checkCalls(n as t.Node);
        });
      else if (child && typeof child === "object" && "type" in child)
        checkCalls(child as t.Node);
    }
  };
  checkCalls(ast);
  return ast;
}
