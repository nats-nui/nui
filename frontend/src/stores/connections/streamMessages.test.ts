import { cardsSetup, docsSo, viewSetup } from "@priolo/jack"
import { createStore } from "@priolo/jon"
import { afterEach, expect, it, vi } from "vitest"
import cnnApi from "@/api/connection"
import { menuSo } from "@/stores/docs/links"
import { DOC_TYPE } from "@/types"
import { CNN_STATUS, type Connection } from "@/types/Connection"
import cnnSo from "./index"

vi.hoisted(() => {
	vi.stubGlobal("Element", class {})
	vi.stubGlobal("document", {
		addEventListener() {},
		documentElement: { style: {} },
		createElement: () => ({ style: {} }),
	})
})
vi.mock("@/api/connection", () => ({ default: { index: vi.fn(), remove: vi.fn(), save: vi.fn() } }))
vi.mock("@/plugins/SocketService/pool", () => ({ socketPool: { connectAll: vi.fn() } }))

afterEach(() => {
	docsSo.setAllDeck([])
	menuSo.setAll([])
})

it.each(["profile update", "newer fetch"])("ignores a stale connection list after a %s", async operation => {
	const original = { id: "changed", hosts: ["nats://first"] } as Connection
	const updated = { ...original, hosts: ["nats://second"] }
	cnnSo.setAll([original])
	let finish: (profiles: Connection[]) => void
	vi.mocked(cnnApi.index).mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
	const stale = cnnSo.fetch()
	if (operation === "profile update") {
		cnnSo.update(updated)
	} else {
		vi.mocked(cnnApi.index).mockResolvedValueOnce([updated])
		const latest = cnnSo.fetch()
		cnnSo.update({ id: original.id, status: CNN_STATUS.RECONNECTING })
		await latest
	}
	const group = createStore(cardsSetup)
	docsSo.setAllDeck([group])
	const view = createStore(viewSetup)
	Object.assign(view.state, { uuid: crypto.randomUUID(), type: DOC_TYPE.STREAM_MESSAGES, connectionId: original.id })
	await group.add({ view })

	finish([original])
	await stale
	expect(group.state.all).toContain(view)
	expect(cnnSo.getById(original.id)).toEqual(updated)
})

it("invalidates cards when a failed save may have persisted and its readback is superseded", async () => {
	const original = { id: "changed", hosts: ["nats://first"] } as Connection
	const updated = { ...original, hosts: ["nats://second"] }
	cnnSo.setAll([original])
	const group = createStore(cardsSetup)
	docsSo.setAllDeck([group])
	const view = createStore(viewSetup)
	Object.assign(view.state, { uuid: crypto.randomUUID(), type: DOC_TYPE.STREAM_MESSAGES, connectionId: original.id })
	await group.add({ view })
	vi.mocked(cnnApi.save).mockRejectedValueOnce("connection refresh failed")
	const readback = new Promise<(profiles: Connection[]) => void>(started => {
		vi.mocked(cnnApi.index).mockImplementationOnce(() => new Promise(finish => started(finish)))
	})
	const saved = expect(cnnSo.save(updated)).rejects.toBe("connection refresh failed")
	const finish = await readback
	const other = { ...original, id: "other" }
	cnnSo.update(other)
	finish([updated])
	await saved
	expect(group.state.all).not.toContain(view)
	expect(cnnSo.getById(other.id)).toEqual(other)
})

it.each(["replace", "delete"])("closes Stream Messages and cancels its delete confirmation on profile %s", async operation => {
	const profile = { id: "changed", hosts: ["nats://first"] } as Connection
	const other = { ...profile, id: "other" }
	cnnSo.setAll([profile, other])
	const group = createStore(cardsSetup)
	docsSo.setAllDeck([group])
	function streamMessages(connectionId: string) {
		const view = createStore(viewSetup)
		Object.assign(view.state, { uuid: crypto.randomUUID(), type: DOC_TYPE.STREAM_MESSAGES, connectionId })
		return view
	}
	const open = streamMessages(profile.id)
	const pinned = streamMessages(profile.id)
	const otherCard = streamMessages(other.id)
	const pinnedStream = createStore(viewSetup)
	Object.assign(pinnedStream.state, { uuid: "saved-stream", type: DOC_TYPE.STREAM })
	pinnedStream.setLinked(streamMessages(profile.id))
	await group.add({ view: open })
	await group.add({ view: otherCard })
	await menuSo.add({ view: open })
	await menuSo.add({ view: pinned })
	await menuSo.add({ view: pinnedStream })
	const confirmation = open.alertOpen({ title: "MESSAGE DELETE", body: "Delete this message?" })

	cnnSo.update(structuredClone(profile))
	expect(group.state.all).toContain(open)
	expect(open.state.alert.open).toBe(true)
	if (operation === "replace") {
		cnnSo.update({ ...profile, hosts: ["nats://second"] })
	} else {
		await cnnSo.delete(profile.id)
		expect(cnnApi.remove).toHaveBeenCalledWith(profile.id)
	}
	await expect(confirmation).resolves.toBe(false)
	expect(group.state.all).toEqual([otherCard])
	expect(menuSo.state.all).toEqual([pinnedStream])
	expect(pinnedStream.state.linked).toBeNull()
})
