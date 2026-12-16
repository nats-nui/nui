import { getObjectStores, stateFromConfig } from "@/mocks/data/objectStores"
import { removeStoreObjects } from "@/mocks/data/objects"
import { ObjectStoreConfig, ObjectStoreState } from "@/types/ObjectStore"
import { camelToSnake, snakeToCamel } from "@/utils/object"
import { rest } from "msw"

function responseState(state: ObjectStoreState, withConfig: boolean) {
	const result = camelToSnake({ ...state, config: withConfig ? state.config : null })
	result.metadata = state.metadata
	if (result.config) result.config.metadata = state.config.metadata
	return result
}

const handlers = [
	rest.get("*/api/connection/:connectionId/obj", (req, res, ctx) => {
		const stores = getObjectStores(req.params.connectionId as string)
		return res(ctx.json(stores.map(store => responseState(store, false))))
	}),
	rest.get("*/api/connection/:connectionId/obj/:bucket", (req, res, ctx) => {
		const stores = getObjectStores(req.params.connectionId as string)
		const store = stores.find(item => item.bucket == req.params.bucket)
		return store ? res(ctx.json(responseState(store, true))) : res(ctx.status(404), ctx.json({ error: "object store not found" }))
	}),
	rest.post("*/api/connection/:connectionId/obj", async (req, res, ctx) => {
		const raw = await req.json()
		const config: ObjectStoreConfig = snakeToCamel(raw)
		config.metadata = raw.metadata
		const stores = getObjectStores(req.params.connectionId as string)
		if (!config.bucket || stores.some(item => item.bucket == config.bucket)) return res(ctx.status(422), ctx.json({ error: "invalid or duplicate name" }))
		const state = stateFromConfig(config)
		stores.push(state)
		return res(ctx.json(responseState(state, false)))
	}),
	rest.post("*/api/connection/:connectionId/obj/:bucket", async (req, res, ctx) => {
		const raw = await req.json()
		const config: ObjectStoreConfig = snakeToCamel(raw)
		config.metadata = raw.metadata
		const stores = getObjectStores(req.params.connectionId as string)
		const index = stores.findIndex(item => item.bucket == req.params.bucket)
		if (index < 0 || config.bucket != req.params.bucket) return res(ctx.status(404), ctx.json({ error: "object store not found" }))
		stores[index] = { ...stateFromConfig(config), size: stores[index].size, sealed: stores[index].sealed }
		return res(ctx.json(responseState(stores[index], false)))
	}),
	rest.delete("*/api/connection/:connectionId/obj/:bucket", (req, res, ctx) => {
		const stores = getObjectStores(req.params.connectionId as string)
		const index = stores.findIndex(item => item.bucket == req.params.bucket)
		if (index < 0) return res(ctx.status(404), ctx.json({ error: "object store not found" }))
		stores.splice(index, 1)
		removeStoreObjects(req.params.connectionId as string, req.params.bucket as string)
		return res(ctx.status(200))
	}),
]

export default handlers
