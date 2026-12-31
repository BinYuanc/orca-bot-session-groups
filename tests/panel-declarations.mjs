import fs from 'node:fs'
import path from 'node:path'
import {parse} from 'acorn'

// Extract entire top-level declarations from the shipped, generated panel.
// The declaration names form the fixture's explicit interface; layout and
// source-file ownership can change without changing the original assertions.
export function panelDeclarations(root, names, {optional=[]}={}) {
    const html=fs.readFileSync(path.join(root,'panel/index.html'),'utf8')
    const requested=new Set([...names,...optional])
    const found=new Map()
    for (const match of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)) {
        const source=match[1]
        const ast=parse(source,{ecmaVersion:'latest',sourceType:'script'})
        for (const node of ast.body) {
            if (node.type==='FunctionDeclaration' && requested.has(node.id?.name)) {
                if (found.has(node.id.name)) throw Error('Duplicate declaration: '+node.id.name)
                found.set(node.id.name,source.slice(node.start,node.end))
            } else if (node.type==='VariableDeclaration') {
                for (const decl of node.declarations) {
                    if (decl.id.type!=='Identifier'||!requested.has(decl.id.name)) continue
                    if (found.has(decl.id.name)) throw Error('Duplicate declaration: '+decl.id.name)
                    found.set(decl.id.name,node.kind+' '+source.slice(decl.start,decl.end)+';')
                }
            }
        }
    }
    for (const name of names) if (!found.has(name)) throw Error('Panel fixture interface missing: '+name)
    return [...found.values()].join('\n')
}
