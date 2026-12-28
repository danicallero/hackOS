/** Reads from the source which colour each text and symbol has, and what it is painted on. */

import ts from "typescript";
import { PAGE_INK } from "@/components/form-ink";

/** The conditions a colour was chosen under, so two sides of the same `?:` are never paired. */
export type When = Record<string, boolean>;

export interface Choice {
  /** `colors.label`, `ink.card`, or a colour written out. */
  color: string;
  when: When;
}

export interface Painted {
  line: number;
  /** The name of the symbol, or null for text. */
  symbol: string | null;
  choices: Choice[];
  size: number;
  bold: boolean;
  /** From the nearest fill outwards; empty when it sits straight on the page. */
  grounds: Choice[][];
}

export interface Reading {
  painted: Painted[];
  /** Colours that arrive from outside the file, or from a function. */
  unread: { line: number; code: string }[];
}

type TypeScale = Record<string, { fontSize: number; fontWeight: string }>;
type Style = Partial<Record<string, Choice[] | null>>;

const TEXT = /^(Animated\.)?(Text|AppText|InkText|TextInput|InkTextInput)$/;

export function agree(a: When, b: When) {
  return Object.entries(a).every(([key, value]) => b[key] === undefined || b[key] === value);
}

const under = (choices: Choice[], when: When) =>
  choices
    .filter((choice) => agree(choice.when, when))
    .map((choice) => ({ ...choice, when: { ...choice.when, ...when } }));

function condition(node: ts.Expression): [string, boolean] {
  if (ts.isParenthesizedExpression(node)) return condition(node.expression);
  if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.ExclamationToken) {
    const [key, value] = condition(node.operand as ts.Expression);
    return [key, !value];
  }
  if (ts.isIdentifier(node)) {
    const value = declared(node);
    if (value && ts.isBinaryExpression(value)) return [value.getText().replace(/\s+/g, " "), true];
  }
  return [node.getText().replace(/\s+/g, " "), true];
}

/** The declaration a name refers to, looked for from where it is used outwards. */
function declared(name: ts.Identifier): ts.Expression | null {
  for (let scope: ts.Node = name.parent; scope; scope = scope.parent) {
    if (ts.isFunctionLike(scope)) {
      for (const parameter of scope.parameters) {
        if (!ts.isObjectBindingPattern(parameter.name)) continue;
        const own = parameter.name.elements.find((item) => item.name.getText() === name.text);
        if (own) return own.initializer ?? null;
      }
    }
    if (!ts.isBlock(scope) && !ts.isSourceFile(scope)) continue;
    for (const statement of scope.statements) {
      if (!ts.isVariableStatement(statement)) continue;
      for (const variable of statement.declarationList.declarations)
        if (variable.name.getText() === name.text) return variable.initializer ?? null;
    }
  }
  return null;
}

const INK_SOURCE = /\b(useInk|useWashInk|washInk|InkContext|\w+_INK)\b/;

/** `ink` may also be the name of another set of colours, whose tokens would be measured as these. */
function isAppInk({ expression, name }: ts.PropertyAccessExpression) {
  if (!Object.hasOwn(PAGE_INK, name.text)) return false;
  const value = ts.isIdentifier(expression) ? declared(expression) : null;
  return !value || INK_SOURCE.test(value.getText());
}

/** The colour behind `ink.mark` when a hook of the same file gives `ink`: `useDialColors()`. */
function fromHook({ expression, name }: ts.PropertyAccessExpression): ts.Expression | null {
  const call = ts.isIdentifier(expression) ? declared(expression) : null;
  if (!call || !ts.isCallExpression(call)) return null;
  const hook = call
    .getSourceFile()
    .statements.find(
      (one): one is ts.FunctionDeclaration =>
        ts.isFunctionDeclaration(one) && one.name?.text === call.expression.getText(),
    );
  const given = hook?.body?.statements.find(ts.isReturnStatement)?.expression;
  if (!given || !ts.isObjectLiteralExpression(given)) return null;
  const property = given.properties.find((one) => one.name?.getText() === name.text);
  return property && ts.isPropertyAssignment(property) ? property.initializer : null;
}

function read(node: ts.Expression, depth = 0): Choice[] | null {
  if (depth > 6) return null;
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isNonNullExpression(node))
    return read(node.expression, depth);
  if (ts.isStringLiteralLike(node)) return [{ color: node.text, when: {} }];
  if (ts.isConditionalExpression(node)) {
    const [key, value] = condition(node.condition);
    const yes = read(node.whenTrue, depth);
    const no = read(node.whenFalse, depth);
    return yes && no ? [...under(yes, { [key]: value }), ...under(no, { [key]: !value })] : null;
  }
  if (ts.isPropertyAccessExpression(node)) {
    const given = fromHook(node);
    if (given) return read(given, depth + 1);
    const owner = node.expression.getText();
    if (!/^(colors|ink|page|useInk\(\)|PAGE_INK|BACKDROP_INK)$/.test(owner)) return null;
    const table = /^(colors|\w+_INK)$/.test(owner) ? owner : "ink";
    if (table === "ink" && !isAppInk(node)) return null;
    return [{ color: `${table}.${node.name.text}`, when: {} }];
  }
  if (
    ts.isBinaryExpression(node) &&
    node.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken
  ) {
    const given = read(node.left, depth) ?? [];
    const otherwise = read(node.right, depth);
    return otherwise && [...given, ...otherwise];
  }
  if (ts.isIdentifier(node)) {
    if (node.text === "undefined") return [];
    const value = declared(node);
    return value && read(value, depth + 1);
  }
  return null;
}

function readStyle(node: ts.Expression, scale: TypeScale, when: When, into: Style) {
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node))
    return readStyle(node.expression, scale, when, into);
  if (ts.isArrayLiteralExpression(node)) {
    for (const element of node.elements) readStyle(element as ts.Expression, scale, when, into);
  } else if (ts.isArrowFunction(node) && !ts.isBlock(node.body)) {
    readStyle(node.body, scale, when, into);
  } else if (ts.isConditionalExpression(node)) {
    const [key, value] = condition(node.condition);
    readStyle(node.whenTrue, scale, { ...when, [key]: value }, into);
    readStyle(node.whenFalse, scale, { ...when, [key]: !value }, into);
  } else if (
    ts.isBinaryExpression(node) &&
    node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken
  ) {
    const [key, value] = condition(node.left);
    readStyle(node.right, scale, { ...when, [key]: value }, into);
  } else if (ts.isPropertyAccessExpression(node) && node.expression.getText() === "type") {
    into[`type:${node.name.text}`] = [];
  } else if (ts.isIdentifier(node)) {
    const value = declared(node);
    if (value) readStyle(value, scale, when, into);
  } else if (ts.isObjectLiteralExpression(node)) {
    for (const property of node.properties) {
      if (ts.isSpreadAssignment(property)) readStyle(property.expression, scale, when, into);
      if (!ts.isPropertyAssignment(property)) continue;
      const name = property.name.getText();
      if (name === "fontSize" || name === "fontWeight")
        into[`${name}:${property.initializer.getText().replace(/"/g, "")}`] = [];
      if (name === "experimental_backgroundImage") into.backgroundColor = null;
      if (name !== "color" && name !== "backgroundColor") continue;
      const chosen = read(property.initializer);
      const before = into[name];
      const conditions = Object.entries(when);
      if (!chosen) into[name] = null;
      else if (conditions.length === 0 || before === undefined) into[name] = under(chosen, when);
      else if (before)
        into[name] = [
          ...(conditions.length === 1
            ? under(before, { [conditions[0][0]]: !conditions[0][1] })
            : before),
          ...under(chosen, when),
        ];
    }
  }
}

export function readColours(tree: ts.SourceFile, scale: TypeScale): Reading {
  const painted: Painted[] = [];
  const unread: Reading["unread"] = [];
  const lineOf = (node: ts.Node) => tree.getLineAndCharacterOfPosition(node.getStart()).line + 1;

  /** `grounds` is null once a fill cannot be read: what is on it cannot be judged either. */
  const visit = (node: ts.Node, grounds: Choice[][] | null) => {
    if (!ts.isJsxElement(node) && !ts.isJsxSelfClosingElement(node)) {
      ts.forEachChild(node, (child) => visit(child, grounds));
      return;
    }
    const opening = ts.isJsxElement(node) ? node.openingElement : node;
    const tag = opening.tagName.getText();
    const style: Style = {};
    let tint: Choice[] | null | undefined;
    let symbol: string | undefined;
    for (const attribute of opening.attributes.properties) {
      if (!ts.isJsxAttribute(attribute) || !attribute.initializer) continue;
      const value = ts.isJsxExpression(attribute.initializer)
        ? attribute.initializer.expression
        : (attribute.initializer as ts.StringLiteral);
      if (!value) continue;
      const name = attribute.name.getText();
      if (name === "style") readStyle(value, scale, {}, style);
      if (name === "name") symbol = value.getText();
      if (name === "tintColor") {
        tint = read(value);
        if (tint === null) unread.push({ line: lineOf(attribute), code: value.getText() });
      }
    }
    const fill = style.backgroundColor;
    if (fill === null) unread.push({ line: lineOf(opening), code: `${tag} backgroundColor` });
    if (style.color === null) unread.push({ line: lineOf(opening), code: `${tag} color` });
    const inside = fill === null ? null : fill?.length && grounds ? [fill, ...grounds] : grounds;

    const colour = TEXT.test(tag) ? style.color : tag.endsWith("SymbolView") ? tint : undefined;
    if (colour?.length && inside) {
      const names = Object.keys(style);
      const last = (prefix: string) =>
        names.findLast((name) => name.startsWith(prefix))?.slice(prefix.length);
      const base = scale[last("type:") ?? ""];
      painted.push({
        line: lineOf(opening),
        symbol: TEXT.test(tag) ? null : (symbol ?? ""),
        choices: colour,
        size: Number(last("fontSize:")) || base?.fontSize || 0,
        bold: Number(last("fontWeight:") ?? base?.fontWeight ?? 400) >= 700,
        grounds: inside,
      });
    }
    for (const attribute of opening.attributes.properties) visit(attribute, inside);
    if (ts.isJsxElement(node)) for (const child of node.children) visit(child, inside);
  };
  visit(tree, []);
  return { painted, unread };
}
