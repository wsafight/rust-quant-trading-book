import ts from 'typescript';

export function labIds(text) {
  const file = ts.createSourceFile('lab.tsx', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const ids = new Set();
  function visit(node) {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      ['markLabComplete', 'useLabCompletion'].includes(node.expression.text)
    ) {
      const [id] = node.arguments;
      if (!id || !ts.isStringLiteral(id) || !id.text.trim())
        throw Error('Expected literal lab completion id');
      ids.add(id.text);
    }
    ts.forEachChild(node, visit);
  }
  visit(file);
  return ids;
}

// Only inspect static JSX attributes. Do not evaluate expressions from MDX.
export function* codeCards(txt) {
  for (const m of txt.matchAll(/<AnnotatedCode\b([\s\S]*?)\n\/>/g)) {
    const sf = ts.createSourceFile(
      'ac.tsx',
      `<AnnotatedCode ${m[1]} />`,
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TSX,
    );
    const evalNode = (node) => {
      if (!node) return undefined;
      if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
      if (ts.isJsxExpression(node)) return evalNode(node.expression);
      if (ts.isArrayLiteralExpression(node)) return node.elements.map(evalNode);
      if (ts.isObjectLiteralExpression(node)) {
        const obj = {};
        for (const p of node.properties) {
          if (ts.isPropertyAssignment(p)) obj[p.name.getText(sf)] = evalNode(p.initializer);
        }
        return obj;
      }
      return undefined;
    };
    const tag = sf.statements[0]?.expression;
    if (!tag || !ts.isJsxSelfClosingElement(tag) || sf.parseDiagnostics.length)
      throw Error('Invalid AnnotatedCode');
    let codeStr = '';
    let annotations = [];
    for (const attr of tag.attributes.properties) {
      if (!ts.isJsxAttribute(attr)) continue;
      const name = attr.name.getText(sf);
      if (name === 'code') codeStr = evalNode(attr.initializer) ?? '';
      if (name === 'annotations') annotations = evalNode(attr.initializer) ?? [];
    }
    if (!codeStr || !annotations.length) throw Error('Missing static code or annotations');
    yield { codeStr, annotations };
  }
}
