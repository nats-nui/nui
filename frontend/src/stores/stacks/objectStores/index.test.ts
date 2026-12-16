import { createStore } from "@priolo/jon"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { DOC_TYPE } from "@/types"
import { STORAGE } from "@/types/Stream"
import setup from "./index"

const mocks = vi.hoisted(() => ({
	remove: vi.fn(), findAll: vi.fn(), getAllCards: vi.fn(),
	alertOpen: vi.fn(), setSnackbar: vi.fn(),
}))
vi.mock("@/api/objectStores", () => ({ default: { remove: mocks.remove } }))
vi.mock("@/stores/connections", () => ({ default: { getById: vi.fn() } }))
vi.mock("@priolo/jack", () => ({
	docsSo: { getAllCards: mocks.getAllCards }, utils: { findAll: mocks.findAll },
}))
vi.mock("@/stores/stacks/viewBase", () => ({
	default: {
		state: {}, getters: { getSerialization: () => ({}) },
		actions: { setSerialization: vi.fn(), alertOpen: mocks.alertOpen },
		mutators: { setSnackbar: mocks.setSnackbar },
	},
}))
vi.mock("../loadBase", () => ({ default: { state: {}, actions: {} } }))
vi.mock("./utils/factory", () => ({ buildObjectStore: vi.fn(), buildObjectStoreNew: vi.fn() }))

describe("object store list", () => {
	beforeEach(() => {
		vi.clearAllMocks()
		mocks.alertOpen.mockResolvedValue(true)
		mocks.remove.mockResolvedValue(undefined)
	})

	it("deletes only matching cards for the selected connection and object store", async () => {
		const store = createStore(setup)
		const remove = vi.fn()
		const detail = { state: { type: DOC_TYPE.OBJECT_STORE, objectStore: { bucket: "files" }, group: { remove }, parent: null } }
		const child = { state: { type: DOC_TYPE.OBJECTS, bucket: { bucket: "files" }, group: { remove }, parent: detail } }
		const detached = { state: { type: DOC_TYPE.OBJECT, bucket: { bucket: "files" }, group: { remove }, parent: null } }
		const other = { state: { type: DOC_TYPE.OBJECT_STORE, objectStore: { bucket: "other" }, group: { remove }, parent: null } }
		mocks.findAll.mockReturnValue([detail, child, detached, other])
		store.state.connectionId = "connection"
		store.state.select = "files"
		store.state.all = [{ bucket: "files", description: "", ttl: 0, storageType: STORAGE.FILE,
			replicas: 1, sealed: false, size: 0, backingStore: "", metadata: null, compressed: false, config: null }]
		await store.delete()
		expect(mocks.remove).toHaveBeenCalledWith("connection", "files", { store })
		expect(mocks.findAll).toHaveBeenCalledWith(undefined, { connectionId: "connection" })
		expect(remove).toHaveBeenCalledTimes(2)
		expect(remove).toHaveBeenCalledWith({ view: detail, anim: false })
		expect(remove).toHaveBeenCalledWith({ view: detached, anim: false })
		expect(store.state.all).toEqual([])
	})

	it("does nothing when deletion is cancelled", async () => {
		const store = createStore(setup)
		store.state.select = "files"
		mocks.alertOpen.mockResolvedValue(false)
		await store.delete()
		expect(mocks.remove).not.toHaveBeenCalled()
	})
})
