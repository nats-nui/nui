import { createStore } from "@priolo/jon"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { DOC_TYPE } from "@/types"
import setup from "./detail"

const mocks = vi.hoisted(() => ({
	build: vi.fn(),
	focus: { shiftKey: false },
}))
vi.mock("@priolo/jack", () => ({
	focusSo: { state: mocks.focus },
	VIEW_SIZE: { COMPACT: "compact" },
	MESSAGE_TYPE: { WARNING: "warning" },
}))
vi.mock("@/stores/stacks/viewBase", () => ({ default: { state: {}, getters: {}, actions: {} } }))
vi.mock("@/stores/connections", () => ({ default: {} }))
vi.mock("@/stores/docs", () => ({ default: { state: { cardOptions: {} } } }))
vi.mock("../buckets/utils/factory", () => ({ buildBuckets: vi.fn() }))
vi.mock("../streams/utils/factory", () => ({ buildStreams: vi.fn() }))
vi.mock("../objectStores/utils/factory", () => ({ buildObjectStores: mocks.build }))
vi.mock("./utils/factory", () => ({
	buildConnectionMessageSend: vi.fn(), buildConnectionMessages: vi.fn(),
	buildConnectionMetrics: vi.fn(), buildConnectionSync: vi.fn(),
}))

describe("connection object stores navigation", () => {
	beforeEach(() => {
		mocks.build.mockReset()
		mocks.focus.shiftKey = false
	})

	it("opens and closes the linked object stores list", () => {
		const store = createStore(setup)
		const addLink = vi.fn()
		const view = { state: { type: DOC_TYPE.OBJECT_STORES } }
		Object.assign(store.state, { connection: { id: "connection" }, group: { addLink }, linked: null })
		mocks.build.mockReturnValue(view)
		store.openObjectStores()
		expect(mocks.build).toHaveBeenCalledWith("connection")
		expect(addLink).toHaveBeenCalledWith({ view, parent: store, anim: true })
		Object.assign(store.state, { linked: view })
		store.openObjectStores()
		expect(addLink).toHaveBeenLastCalledWith({ view: null, parent: store, anim: true })
	})

	it("opens a detached list with Shift even if one is linked", () => {
		const store = createStore(setup)
		const add = vi.fn()
		const view = { state: { type: DOC_TYPE.OBJECT_STORES } }
		Object.assign(store.state, { connection: { id: "connection" }, group: { add }, linked: view })
		mocks.focus.shiftKey = true
		mocks.build.mockReturnValue(view)
		store.openObjectStores()
		expect(add).toHaveBeenCalledWith({ view, parent: store, anim: true })
	})
})
