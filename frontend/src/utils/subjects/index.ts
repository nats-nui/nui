import { CoreCatalog, JetStreamCatalog, OccupiedCatalog, SubjectHit, SubjectNode } from "@/types/Subject"

export type RowChip = { label: string, kind: "live" | "js", title: string }

export const MAX_TREE_CHILDREN = 50

function norm(value: string): string {
	return value.replace(/^[_$]+/, "").toLowerCase()
}

export function rowChip(hit?: SubjectHit, segment?: string): RowChip | null {
	if (!hit) return null
	if (hit.coreCount != null) return { label: "Core NATS", kind: "live", title: "observed via Core NATS" }
	if (hit.kind == "occupied") return null
	if (hit.kind == "kv" || hit.streams.some(s => s.kind == "kv")) {
		return { label: "Key-Value Store", kind: "js", title: "Key-Value Store bucket" }
	}
	if (hit.kind == "object" || hit.streams.some(s => s.kind == "object")) {
		return { label: "Object Store", kind: "js", title: "Object Store bucket" }
	}
	const stream = hit.streams[0]
	if (!stream) return null
	const label = norm(stream.name)
	if ([segment, hit.subject].some(name => name && norm(name) === label)) return null
	return { label: stream.name, kind: "js", title: `JetStream stream ${stream.name}` }
}

export function statusLines(
	core?: CoreCatalog | null,
	js?: JetStreamCatalog | null,
	occupied?: Record<string, Pick<OccupiedCatalog, "error" | "truncated">>,
): string[] {
	const lines: string[] = []
	if (core) {
		if (core.error == "not allowed") lines.push(`This account cannot subscribe to ${core.filter}.`)
		else if (core.error == "timed out") lines.push("The live sample timed out.")
		else if (core.error == "interrupted") lines.push("The live sample ended early.")
		else if (core.error == "too much traffic") lines.push("Too much traffic to sample. Try a narrower subject pattern.")
		else if (core.error) lines.push("Could not finish the live sample. Check the connection and try again.")
		else if (core.truncated || core.dropped) lines.push("The live sample is incomplete. Try a narrower subject pattern.")
		else if (!core.subjects.length) lines.push(`No visible traffic matched ${core.filter} during this sample.`)
	}
	if (js?.error == "not enabled on this server") lines.push("JetStream is not enabled on this server.")
	else if (js?.error == "not allowed") lines.push("This account cannot list JetStream subjects.")
	else if (js?.error) lines.push(js.streams.length ? "Could not refresh all JetStream subjects." : "Could not load JetStream subjects.")
	else if (js?.truncated || js?.streams.some(stream => stream.truncated)) lines.push("Only part of the JetStream subject list is shown.")

	const lists = Object.values(occupied ?? {})
	if (lists.some(list => list.error)) lines.push("Could not list all stored subjects.")
	else if (lists.some(list => list.truncated)) lines.push("The stored subject list is incomplete.")
	return lines
}

export function leafTitle(path: string, heard?: number, streams?: { name: string, count?: number }[]): string {
	const bits = [path]
	if (heard) bits.push(`${heard} message${heard == 1 ? "" : "s"} in the live sample`)
	for (const stream of streams ?? []) {
		if (stream.count) bits.push(`${stream.count} stored in ${stream.name}`)
		else bits.push(`JetStream stream ${stream.name}`)
	}
	return bits.join(" · ")
}

export function isInternalSubject(subject: string): boolean {
	return /^(\$SYS|\$JS|_INBOX)(\.|$)/.test(subject)
}

export function canListen(filter: string): boolean {
	const value = filter?.trim()
	if (!value || /[\s\x00-\x1f\x7f-\x9f]/.test(value)) return false
	const tokens = value.split(".")
	return tokens.every((token, i) => token !== "" && (token !== ">" || i === tokens.length - 1))
}

export function sampleHint(filter: string, hideInternal: boolean): string | null {
	if (filter && !canListen(filter)) return "Invalid subject. Try orders.created or orders.>."
	if (hideInternal && isInternalSubject(filter)) return "In Filters, turn on Include internal subjects to sample this subject."
	return null
}

export function hasWildcard(subject: string): boolean {
	return subject.split(".").some(token => token == "*" || token == ">")
}

export function isLiteralSubject(subject: string): boolean {
	return canListen(subject) && !hasWildcard(subject)
}

export function matchesPattern(tokens: string[], pattern: string): boolean {
	const parts = pattern.split(".")
	const tail = parts[parts.length - 1] === ">"
	if (tail ? tokens.length < parts.length : tokens.length !== parts.length) return false
	return parts.every((part, i) => part === tokens[i] || part === "*" || tail && i === parts.length - 1)
}

export function occupiedKey(stream: string, pattern?: string): string {
	return JSON.stringify([stream, pattern || ">"])
}

export function flattenHits(opts: {
	core?: CoreCatalog | null
	jetstream?: JetStreamCatalog | null
	occupied?: Record<string, OccupiedCatalog>
	noSysMessages?: boolean
}): SubjectHit[] {
	const bySubject = new Map<string, SubjectHit>()

	const ensure = (subject: string): SubjectHit => {
		let hit = bySubject.get(subject)
		if (!hit) {
			hit = { subject, streams: [] }
			bySubject.set(subject, hit)
		}
		return hit
	}

	for (const item of opts.core?.subjects ?? []) {
		ensure(item.subject).coreCount = item.count
	}

	if (opts.jetstream) {
		const parents = new Map<string, string | null>()
		for (const stream of opts.jetstream.streams ?? []) {
			for (const item of stream.subjects ?? []) {
				const hit = ensure(item.subject)
				hit.kind = item.kind
				const pattern = item.subject
				const expandable = !stream.transformed && (item.kind == "kv" || item.kind == "object" || item.kind == "pattern" && hasWildcard(pattern))
				hit.streams.push({
					name: stream.name,
					kind: stream.kind,
					pattern: expandable ? pattern : undefined,
					transformed: stream.transformed,
					count: item.count,
				})
				if (stream.transformed) parents.set(occupiedKey(stream.name), null)
				else if (expandable) {
					parents.set(occupiedKey(stream.name, pattern), hit.subject)
				}
			}
		}
		for (const [key, occ] of Object.entries(opts.occupied ?? {})) {
			const parent = parents.get(key)
			if (parent === undefined) continue
			for (const item of occ.subjects ?? []) {
				const hit = ensure(item.subject)
				if (parent && !hit.parent && !hit.streams.some(source => source.pattern)) hit.parent = parent
				hit.kind ??= "occupied"
				const row = hit.streams.find(s => s.name == occ.stream)
				if (row) row.count = item.count
				else hit.streams.push({ name: occ.stream, kind: occ.kind, count: item.count })
			}
		}
	}

	return Array.from(bySubject.values())
		.filter(hit => !opts.noSysMessages || !isInternalSubject(hit.subject))
}

export function buildSubjectTree(hits: SubjectHit[]): SubjectNode[] {
	const root: SubjectNode = { segment: "", path: "", children: [], names: 0 }
	const nodes = new Map<string, SubjectNode>()
	const add = (parent: SubjectNode, path: string, segment: string) => {
		const node: SubjectNode = { path, segment, children: [], names: 0 }
		parent.children.push(node)
		nodes.set(path, node)
		return node
	}
	const insert = (hit: SubjectHit) => {
		const dot = hit.subject.indexOf(".")
		const first = dot < 0 ? hit.subject : hit.subject.slice(0, dot)
		const family = nodes.get(first) ?? add(root, first, first)
		if (dot < 0) family.hit = hit
		else add(family, hit.subject, hit.subject.slice(dot + 1)).hit = hit
	}
	for (const hit of hits) if (!hit.parent) insert(hit)
	for (const hit of hits) {
		if (!hit.parent) continue
		const parent = nodes.get(hit.parent)
		if (!parent?.hit) {
			insert(hit)
			continue
		}
		let prefix = ""
		for (const token of hit.parent.split(".")) {
			if (token == "*" || token == ">") break
			prefix += token + "."
		}
		const segment = hit.subject.startsWith(prefix) ? hit.subject.slice(prefix.length) : hit.subject
		parent.children.push({ segment, path: hit.subject, children: [], names: 0, hit })
	}
	countAndSort(root)
	return root.children
}

function countAndSort(node: SubjectNode): number {
	node.names = node.hit ? 1 : 0
	for (const child of node.children) node.names += countAndSort(child)
	node.children.sort((a, b) => a.segment.localeCompare(b.segment))
	if (node.children.length > MAX_TREE_CHILDREN) {
		const hidden = node.children.splice(MAX_TREE_CHILDREN)
		node.children.push({
			segment: `… ${hidden.length} more`,
			path: node.path ? `${node.path}.__more` : "__more",
			children: [],
			names: hidden.reduce((count, child) => count + child.names, 0),
			remainder: true,
		})
	}
	return node.names
}

export function filterHits(hits: SubjectHit[], text: string): SubjectHit[] {
	const needle = text?.toLocaleLowerCase()?.trim()
	if (!needle) return hits
	return hits.filter(hit =>
		hit.subject.toLowerCase().includes(needle)
		|| hit.streams.some(s => s.name.toLowerCase().includes(needle)),
	)
}
