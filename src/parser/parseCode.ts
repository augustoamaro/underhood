import { parse } from "@babel/parser";
import * as t from "@babel/types";

/** JavaScript's own error classes: what a program catches, by name. */
export type ErrorType =
  "Error" | "TypeError" | "ReferenceError" | "RangeError" | "SyntaxError";
export const errorTypes: readonly ErrorType[] = [
  "Error",
  "TypeError",
  "ReferenceError",
  "RangeError",
  "SyntaxError",
];
/** The class a native complaint belongs to, as JavaScript named it. */
export function errorTypeOf(error: unknown): ErrorType {
  const name = (error as Error)?.name;
  return errorTypes.includes(name as ErrorType) ? (name as ErrorType) : "Error";
}
export class InterpreterError extends Error {
  constructor(
    message: string,
    public line?: number,
    /** The class a program that catches this error receives. */
    public type: ErrorType = "Error",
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
  "SequenceExpression",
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
  "ForInStatement",
  "BreakStatement",
  "ContinueStatement",
  "ConditionalExpression",
  "ClassDeclaration",
  "ClassBody",
  "ClassMethod",
  "ClassProperty",
  "NewExpression",
  "AwaitExpression",
  "Super",
  "FunctionDeclaration",
  "FunctionExpression",
  "ArrowFunctionExpression",
  "AssignmentPattern",
  "CallExpression",
  "MemberExpression",
  "OptionalMemberExpression",
  "OptionalCallExpression",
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
  "in",
  "instanceof",
]);
/** Imports a tutorial starts with; they are accepted and mean nothing here. */
const reactImports = new Set(["react", "react-dom", "react-dom/client"]);
const jsxNodes = [
  "JSXElement",
  "JSXFragment",
  "JSXOpeningElement",
  "JSXClosingElement",
  "JSXOpeningFragment",
  "JSXClosingFragment",
  "JSXIdentifier",
  "JSXAttribute",
  "JSXSpreadAttribute",
  "JSXText",
  "JSXExpressionContainer",
  "JSXEmptyExpression",
  "ImportDeclaration",
  "ImportSpecifier",
  "ImportDefaultSpecifier",
  "ExportDefaultDeclaration",
  "ExportNamedDeclaration",
];
export function parseCode(code: string, mode: "js" | "react" = "js"): t.File {
  if (code.length > 20_000)
    throw new InterpreterError(
      "This program is too large. Keep examples under 20,000 characters.",
    );
  let ast: t.File;
  try {
    // The two modes never share a parser: with JSX on, TypeScript's <T>value
    // stops being valid, so the JS·TS mode must not have it.
    ast = parse(code, {
      sourceType: mode === "react" ? "module" : "script",
      plugins: mode === "react" ? ["typescript", "jsx"] : ["typescript"],
      errorRecovery: false,
    });
  } catch (error) {
    const e = error as Error & { loc?: { line: number; column: number } };
    // The banner already names the line; Babel's "(2:4)" counts columns
    // from zero, which reads as a typo to a person.
    const message = e.loc
      ? `${e.message.replace(/\.?\s*\(\d+:\d+\)$/, "")}, at column ${e.loc.column + 1}.`
      : e.message;
    throw new InterpreterError(message, e.loc?.line);
  }
  let count = 0;
  const validate = (node: t.Node, parent?: t.Node, depth = 0) => {
    if (++count > 4_000 || depth > 80)
      throw new InterpreterError(
        "This program is too complex. Try a smaller example.",
        node.loc?.start.line,
      );
    if (mode === "react") {
      if (t.isImportDeclaration(node) && !reactImports.has(node.source.value))
        unsupported(
          node,
          `importing "${node.source.value}"; only react and react-dom can be imported here, and they need no import at all`,
        );
      if (t.isJSXMemberExpression(node) || t.isJSXNamespacedName(node))
        unsupported(node, "tags with a dot or a colon in their name");
    }
    if (mode === "react" && jsxNodes.includes(node.type)) {
      for (const key of t.VISITOR_KEYS[node.type] ?? []) {
        const child = (node as unknown as Record<string, unknown>)[key];
        for (const n of Array.isArray(child) ? child : [child])
          if (n && typeof n === "object" && "type" in n)
            validate(n as t.Node, node, depth + 1);
      }
      return;
    }
    if (t.isClassExpression(node))
      unsupported(node, "class expressions: give the class a name, class X {}");
    if (
      t.isPrivateName(node) ||
      node.type === "ClassPrivateProperty" ||
      node.type === "ClassPrivateMethod"
    )
      unsupported(node, "private names, like #total");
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
        node.left.declarations.length !== 1)
    )
      unsupported(
        node,
        node.await
          ? "for await; await one promise at a time inside the loop"
          : "for…of takes one new variable: for (const x of xs)",
      );
    if (
      t.isForInStatement(node) &&
      (!t.isVariableDeclaration(node.left) ||
        node.left.declarations.length !== 1 ||
        !t.isIdentifier(node.left.declarations[0].id))
    )
      unsupported(node, "for…in takes one new variable: for (const key in o)");
    if (t.isCatchClause(node) && node.param && !t.isIdentifier(node.param))
      unsupported(node, "destructuring");
    if ((t.isBreakStatement(node) || t.isContinueStatement(node)) && node.label)
      unsupported(node, "labels");
    if (t.isVariableDeclaration(node) && node.declare)
      unsupported(node, "ambient declarations do not create runtime variables");
    if (t.isClassMethod(node) || t.isClassProperty(node)) {
      if (node.static) unsupported(node, "static members");
      if (node.computed) unsupported(node, "computed member names");
      if (
        t.isClassMethod(node) &&
        node.kind !== "constructor" &&
        node.kind !== "method"
      )
        unsupported(node, "getters and setters");
    }
    if (t.isFunction(node)) {
      if (node.generator) unsupported(node, "generators");
      if (t.isFunctionDeclaration(node) && !node.id)
        unsupported(node, "a function declaration needs a name");
      if (t.isObjectMethod(node) && (node.kind !== "method" || node.computed))
        unsupported(node, "getters, setters and computed method names");
    }
    if (t.isBinaryExpression(node) && !binary.has(node.operator))
      unsupported(node, node.operator);
    if (
      t.isUnaryExpression(node) &&
      !["!", "+", "-", "typeof", "void", "delete"].includes(node.operator)
    )
      unsupported(node, node.operator);
    if (
      t.isUnaryExpression(node, { operator: "delete" }) &&
      !t.isMemberExpression(node.argument)
    )
      unsupported(node, "delete removes a property, as in delete o.key");
    const place = (n: t.Node) =>
      t.isIdentifier(n) ||
      t.isMemberExpression(n) ||
      t.isArrayPattern(n) ||
      t.isObjectPattern(n);
    if (
      t.isAssignmentExpression(node) &&
      (!place(node.left) ||
        ![
          "=",
          "+=",
          "-=",
          "*=",
          "/=",
          "%=",
          "**=",
          "??=",
          "||=",
          "&&=",
        ].includes(node.operator))
    )
      unsupported(node, node.operator);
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
    if (t.isMemberExpression(node) || t.isOptionalMemberExpression(node)) {
      if (t.isPrivateName(node.property)) unsupported(node, "private names");
      // A computed call reaches only a function the program stored itself
      // (`fs[0]()`, `actions[name]()`); the interpreter checks that when it
      // runs. console has nothing stored: it is only ever console.log.
      if (node.computed && t.isIdentifier(node.object, { name: "console" }))
        unsupported(
          node,
          "console is reserved for console.log, error, warn and info",
        );
    }

    if (
      t.isIdentifier(node) &&
      node.name === "console" &&
      !(t.isMemberExpression(parent) && parent.object === node)
    )
      unsupported(
        node,
        "console is reserved for console.log, error, warn and info",
      );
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
    "Boolean",
    "parseInt",
    "parseFloat",
    "isNaN",
    "isFinite",
    "Array",
    "prompt",
    "confirm",
    "alert",
    "setTimeout",
    "clearTimeout",
    "setInterval",
    "clearInterval",
    ...(mode === "react"
      ? [
          "render",
          "createRoot",
          "useState",
          "useEffect",
          "useRef",
          "useReducer",
          "memo",
          "useMemo",
          "useCallback",
        ]
      : []),
  ]);
  const callable = new Set([
    "Super",
    "Identifier",
    "CallExpression",
    "OptionalCallExpression",
    "FunctionExpression",
    "ArrowFunctionExpression",
    "MemberExpression",
    "OptionalMemberExpression",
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
    if (t.isClassDeclaration(node) && node.id) declared.add(node.id.name);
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
    if (!t.isCallExpression(node) && !t.isOptionalCallExpression(node)) return;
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
