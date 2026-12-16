import { createStore } from "@priolo/jon"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { EDIT_STATE } from "@/types"
import { STORAGE } from "@/types/Stream"
import setup from "./detail"

const mocks = vi.hoisted(() => ({
	create: vi.fn(), update: vi.fn(), get: vi.fn(), findInRoot: vi.fn(),
	snackbar: vi.fn(), buildObjects: vi.fn(),
}))
vi.mock("@/api/objectStores", () => ({ default: { create: mocks.create, update: mocks.update, get: mocks.get } }))
vi.mock("@/stores/docs", () => ({ default: { state: { cardOptions: {} } } }))
vi.mock("@priolo/jack", () => ({
	focusSo: { state: { shiftKey: false } },
	utils: { findInRoot: mocks.findInRoot },
	VIEW_SIZE: { COMPACT: "compact" },
}))
vi.mock("@/stores/stacks/viewBase", () => ({
	default: {
		state: {}, getters: { getSerialization: () => ({}) }, actions: { setSerialization: vi.fn() },
		mutators: { setSnackbar: mocks.snackbar },
	},
}))
vi.mock("../loadBase", () => ({ default: { state: {}, actions: {} } }))
vi.mock("../objects/utils/factory", () => ({ buildObjects: mocks.buildObjects }))
vi.mock("../../docs/utils/factory", () => ({ buildStore: vi.fn() }))

const config = { bucket: "files", maxAge: 100, storage: STORAGE.FILE, numReplicas: 1 }
const complete = {
	bucket: "files", description: "", ttl: 100, storageType: STORAGE.FILE, replicas: 1,
	sealed: false, size: 0, backingStore: "JetStream", metadata: null, compressed: false, config,
}

describe("object store detail", () => {
	beforeEach(() => {
		vi.clearAllMocks()
		mocks.create.mockResolvedValue({ ...complete, config: null })
		mocks.update.mockResolvedValue({ ...complete, config: null })
		mocks.get.mockResolvedValue(complete)
		mocks.findInRoot.mockReturnValue(null)
	})

	it("creates then reloads the config and updates its parent list", async () => {
		const store = createStore(setup)
		const parent = { update: vi.fn(), setSelect: vi.fn() }
		mocks.findInRoot.mockReturnValue(parent)
		Object.assign(store.state, { connectionId: "connection", objectStore: complete, editState: EDIT_STATE.NEW, group: { state: { all: [] } } })
		await store.save()
		expect(mocks.create).toHaveBeenCalledWith("connection", config, { store })
		expect(mocks.get).toHaveBeenCalledWith("connection", "files", { store, manageAbort: true })
		expect(parent.update).toHaveBeenCalledWith(expect.objectContaining({ bucket: "files", config: null }))
		expect(store.state.objectStore.config).toEqual(config)
		expect(store.state.editState).toBe(EDIT_STATE.READ)
	})

	it("rejects a name changed through JSON configuration", async () => {
		const store = createStore(setup)
		Object.assign(store.state, { connectionId: "connection", objectStore: { ...complete, config: { ...config, bucket: "other" } }, editState: EDIT_STATE.EDIT })
		await store.save()
		expect(mocks.update).not.toHaveBeenCalled()
		expect(mocks.snackbar).toHaveBeenCalledWith(expect.objectContaining({ title: "NOT SAVED" }), expect.anything())
	})

	it("updates an existing store and reloads its configuration", async () => {
		const store = createStore(setup)
		Object.assign(store.state, { connectionId: "connection", objectStore: complete, editState: EDIT_STATE.EDIT, group: { state: { all: [] } } })
		await store.save()
		expect(mocks.update).toHaveBeenCalledWith("connection", config, { store })
		expect(mocks.get).toHaveBeenCalledWith("connection", "files", { store, manageAbort: true })
		expect(store.state.objectStore.config).toEqual(config)
	})

	it("does not recreate an object store if reloading its config fails", async () => {
		const store = createStore(setup)
		Object.assign(store.state, { connectionId: "connection", objectStore: complete, editState: EDIT_STATE.NEW, group: { state: { all: [] } } })
		mocks.get.mockRejectedValue(new Error("network"))
		await expect(store.save()).rejects.toThrow("network")
		expect(store.state.editState).toBe(EDIT_STATE.READ)
		expect(store.state.objectStore.config).toBeNull()
	})

	it("opens objects using the connection and the object store name", () => {
		const store = createStore(setup)
		const addLink = vi.fn()
		const view = { state: {} }
		mocks.buildObjects.mockReturnValue(view)
		Object.assign(store.state, { connectionId: "connection", objectStore: complete, group: { addLink } })
		store.openObjects()
		expect(mocks.buildObjects).toHaveBeenCalledWith("connection", { bucket: "files" })
		expect(addLink).toHaveBeenCalledWith({ view, parent: store, anim: true })
	})

	it("does not open objects for a store that has not been created", () => {
		const store = createStore(setup)
		Object.assign(store.state, { connectionId: "connection", objectStore: complete, editState: EDIT_STATE.NEW })
		store.openObjects()
		expect(mocks.buildObjects).not.toHaveBeenCalled()
	})
})
