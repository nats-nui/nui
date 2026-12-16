import { beforeEach, describe, expect, it, vi } from "vitest"
import api from "./objectStores"

const ajax = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), delete: vi.fn() }))
vi.mock("@/plugins/AjaxService", () => ({ default: ajax }))

const raw = {
	bucket: "files", description: "", ttl: 0, storage_type: "file", replicas: 1,
	sealed: false, size: 0, backing_store: "JetStream", compressed: false,
	metadata: { "my_key": "value", camelKey: "value2" },
	config: {
		bucket: "files", max_age: 15, num_replicas: 2,
		metadata: { "my_key": "value", camelKey: "value2" },
	},
}

describe("object store API", () => {
	beforeEach(() => vi.clearAllMocks())

	it("maps config fields without changing arbitrary metadata keys", async () => {
		ajax.get.mockResolvedValue(raw)
		const state = await api.get("connection", "files")
		expect(state.config.maxAge).toBe(15)
		expect(state.config.numReplicas).toBe(2)
		expect(state.metadata).toEqual(raw.metadata)
		expect(state.config.metadata).toEqual(raw.config.metadata)
	})

	it("posts snake-case config and leaves metadata untouched", async () => {
		ajax.post.mockResolvedValue({ ...raw, config: null })
		await api.update("connection", {
			bucket: "files", maxAge: 15, numReplicas: 2, metadata: raw.metadata,
		})
		expect(ajax.post).toHaveBeenCalledWith(
			"connection/connection/obj/files",
			expect.objectContaining({ bucket: "files", max_age: 15, num_replicas: 2, metadata: raw.metadata }),
			expect.objectContaining({ noCamel: true, noSnake: true }),
		)
	})

	it("accepts a null empty-list response", async () => {
		ajax.get.mockResolvedValue(null)
		await expect(api.index("connection")).resolves.toEqual([])
	})
})
