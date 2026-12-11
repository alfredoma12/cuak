import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import * as ts from 'typescript'

const root = process.cwd()
const forbiddenVisibleTerms = /nostr|npub|nsec|NIP(?:-\d+)?|relay/i
const visibleAttributes = new Set(['aria-label', 'alt', 'placeholder', 'title'])

function filesIn(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = path.join(directory, entry.name)
    if (entry.isDirectory()) return filesIn(fullPath)
    return entry.isFile() && fullPath.endsWith('.tsx') ? [fullPath] : []
  })
}

function collectTemplateText(node, output) {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    output.push(node.text)
    return
  }
  if (ts.isTemplateExpression(node)) {
    output.push(node.head.text)
    for (const span of node.templateSpans) output.push(span.literal.text)
    return
  }
  ts.forEachChild(node, (child) => collectTemplateText(child, output))
}

function collectRenderedExpression(node, output) {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    output.push(node.text)
    return
  }
  if (ts.isTemplateExpression(node)) {
    output.push(node.head.text)
    for (const span of node.templateSpans) output.push(span.literal.text)
    return
  }
  if (ts.isParenthesizedExpression(node)) {
    collectRenderedExpression(node.expression, output)
    return
  }
  if (ts.isConditionalExpression(node)) {
    collectRenderedExpression(node.whenTrue, output)
    collectRenderedExpression(node.whenFalse, output)
    return
  }
  if (ts.isBinaryExpression(node) && [
    ts.SyntaxKind.AmpersandAmpersandToken,
    ts.SyntaxKind.BarBarToken,
    ts.SyntaxKind.QuestionQuestionToken,
  ].includes(node.operatorToken.kind)) {
    collectRenderedExpression(node.right, output)
  }
}

function visibleText(source, fileName) {
  const parsed = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const output = []
  const visit = (node) => {
    if (ts.isJsxText(node)) output.push(node.text)
    if (ts.isJsxAttribute(node)) {
      const name = node.name.getText(parsed)
      if (visibleAttributes.has(name) && node.initializer) {
        collectTemplateText(node.initializer, output)
      }
      return
    }
    if (ts.isJsxExpression(node) && node.expression) {
      collectRenderedExpression(node.expression, output)
      return
    }
    ts.forEachChild(node, visit)
  }
  visit(parsed)
  return output
}

describe('textos visibles de Cuak', () => {
  it('evita nombres de protocolo y términos técnicos fuera de las páginas legales', () => {
    const directories = [
      path.join(root, 'src', 'components'),
      path.join(root, 'src', 'pages'),
    ]
    const uiFiles = directories.flatMap(filesIn)
      .filter((file) => !['Privacy.tsx', 'Rules.tsx'].includes(path.basename(file)))
    uiFiles.push(path.join(root, 'src', 'App.tsx'))

    const violations = uiFiles.flatMap((file) => {
      const content = readFileSync(file, 'utf8')
      return visibleText(content, file)
        .filter((text) => forbiddenVisibleTerms.test(text))
        .map((text) => `${path.relative(root, file)}: ${text.trim()}`)
    })
    const readme = readFileSync(path.join(root, 'README.md'), 'utf8')
    if (forbiddenVisibleTerms.test(readme)) violations.push('README.md contiene términos técnicos')
    const html = readFileSync(path.join(root, 'index.html'), 'utf8')
    if (forbiddenVisibleTerms.test(html)) violations.push('index.html contiene términos técnicos')

    expect(violations).toEqual([])
  })

  it('limita la mención de la red abierta a una explicación en cada página legal', () => {
    for (const page of ['Privacy.tsx', 'Rules.tsx']) {
      const file = path.join(root, 'src', 'pages', page)
      const text = visibleText(readFileSync(file, 'utf8'), file).join(' ')
      expect(text.match(/Nostr/gi)).toHaveLength(1)
      expect(text).not.toMatch(/npub|nsec|NIP(?:-\d+)?|relay/i)
    }
  })

  it('mantiene únicamente el tema oscuro', () => {
    const css = readFileSync(path.join(root, 'src', 'index.css'), 'utf8')
    const app = readFileSync(path.join(root, 'src', 'App.tsx'), 'utf8')
    const sidebar = readFileSync(path.join(root, 'src', 'components', 'Sidebar.tsx'), 'utf8')
    const html = readFileSync(path.join(root, 'index.html'), 'utf8')
    const viteConfig = readFileSync(path.join(root, 'vite.config.ts'), 'utf8')
    expect(css).toMatch(/color-scheme:\s*dark/)
    expect(css).not.toMatch(/color-scheme:\s*light|prefers-color-scheme|data-theme|theme-toggle/i)
    expect(app + sidebar).not.toMatch(/themeStore|useThemeStore|theme-toggle|prefers-color-scheme|data-theme/i)
    expect(html).toMatch(/name="theme-color"\s+content="#000000"/)
    expect(viteConfig).toMatch(/theme_color:\s*'#000000'/)
    expect(viteConfig).toMatch(/background_color:\s*'#000000'/)
    expect(existsSync(path.join(root, 'src', 'store', 'themeStore.ts'))).toBe(false)
  })
})
