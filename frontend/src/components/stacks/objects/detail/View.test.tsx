import { act, create } from "react-test-renderer"
import { describe, expect, it, vi } from "vitest"
import ObjectDetailView from "./View"



vi.mock("@/components/cards/FrameworkCard", () => ({
	default: ({ children }: any) => <div>{children}</div>,
}))

vi.mock("@/icons/cards/ObjectIcon", () => ({
	default: () => null,
}))

vi.mock("@/themes", () => ({
	cardCls: () => "objects",
}))

vi.mock("@priolo/jack", () => ({
	AlertDialog: () => null,
}))

vi.mock("@priolo/jon", () => ({
	useStore: () => null,
}))

vi.mock("./Actions", () => ({
	default: () => null,
}))

vi.mock("./Form", () => ({
	default: () => null,
}))

function buildStore(name: string, fetchIfVoid = vi.fn()) {
	return {
		state: {
			group: {},
			connectionId: "connection",
			bucket: { bucket: "bucket" },
			object: { name, bucket: "bucket" },
		},
		fetchIfVoid,
	} as any
}

describe("ObjectDetailView", () => {
	it("does not reload when the card updates with the same object identity", () => {
		const fetchIfVoid = vi.fn()
		const store = buildStore("notes.txt", fetchIfVoid)
		let renderer: ReturnType<typeof create>

		act(() => {
			renderer = create(<ObjectDetailView store={store} />)
		})
		expect(fetchIfVoid).toHaveBeenCalledTimes(1)

		// simulate store.fetch() / Form edit replacing store.state.object with a new reference
		store.state.object = { name: "notes.txt", bucket: "bucket", description: "updated" }

		act(() => {
			renderer.update(<ObjectDetailView store={store} />)
		})

		expect(fetchIfVoid).toHaveBeenCalledTimes(1)
	})

	it("loads when switching to a different object store", () => {
		const fetchFirst = vi.fn()
		const fetchSecond = vi.fn()
		const firstStore = buildStore("first.txt", fetchFirst)
		const secondStore = buildStore("second.txt", fetchSecond)
		let renderer: ReturnType<typeof create>

		act(() => {
			renderer = create(<ObjectDetailView store={firstStore} />)
		})
		expect(fetchFirst).toHaveBeenCalledTimes(1)

		act(() => {
			renderer.update(<ObjectDetailView store={secondStore} />)
		})
		expect(fetchSecond).toHaveBeenCalledTimes(1)
	})
})
