import { describe, expect, it } from "vitest"
import { getObjectData, removeStoreObjects } from "./objects"
import { getObjectStores, stateFromConfig } from "./objectStores"

describe("mock object stores", () => {
	it("keeps stores and objects isolated by connection", () => {
		const first = getObjectStores("first-test-connection")
		const second = getObjectStores("second-test-connection")
		first.push(stateFromConfig({ bucket: "only-first" }))
		expect(second.some(store => store.bucket == "only-first")).toBe(false)

		expect(getObjectData("first-test-connection").objects.some(object => object.bucket == "documents")).toBe(true)
		removeStoreObjects("first-test-connection", "documents")
		expect(getObjectData("first-test-connection").objects.some(object => object.bucket == "documents")).toBe(false)
		expect(getObjectData("second-test-connection").objects.some(object => object.bucket == "documents")).toBe(true)
	})
})
