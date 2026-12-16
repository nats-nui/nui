import ajax, { CallOptions } from "@/plugins/AjaxService"
import { ObjectStoreConfig, ObjectStoreState } from "@/types/ObjectStore"
import { Placement, STORAGE } from "@/types/Stream"

interface WireConfig {
	bucket: string
	description?: string
	max_age?: number
	max_bytes?: number
	storage?: STORAGE
	num_replicas?: number
	placement?: Placement
	compression?: boolean
	metadata?: Record<string, string>
}

interface WireState {
	bucket: string
	description: string
	ttl: number
	storage_type: STORAGE
	replicas: number
	sealed: boolean
	size: number
	backing_store: string
	metadata: Record<string, string> | null
	compressed: boolean
	config: WireConfig | null
}

function fromResponse(raw: WireState): ObjectStoreState {
	const config = raw.config
	return {
		bucket: raw.bucket, description: raw.description, ttl: raw.ttl,
		storageType: raw.storage_type, replicas: raw.replicas, sealed: raw.sealed,
		size: raw.size, backingStore: raw.backing_store, metadata: raw.metadata, compressed: raw.compressed,
		config: config ? {
			bucket: config.bucket, description: config.description, maxAge: config.max_age,
			maxBytes: config.max_bytes, storage: config.storage, numReplicas: config.num_replicas,
			placement: config.placement, compression: config.compression, metadata: config.metadata,
		} : null,
	}
}

function configBody(config: ObjectStoreConfig): WireConfig {
	return {
		bucket: config.bucket, description: config.description, max_age: config.maxAge,
		max_bytes: config.maxBytes, storage: config.storage, num_replicas: config.numReplicas,
		placement: config.placement, compression: config.compression, metadata: config.metadata,
	}
}

async function index(connectionId: string, opt?: CallOptions): Promise<ObjectStoreState[]> {
	const result: WireState[] | null = await ajax.get(`connection/${connectionId}/obj`, null, { ...opt, noCamel: true })
	return (result ?? []).map(fromResponse)
}

async function get(connectionId: string, name: string, opt?: CallOptions): Promise<ObjectStoreState> {
	const result = await ajax.get(`connection/${connectionId}/obj/${name}`, null, { ...opt, noCamel: true })
	return fromResponse(result)
}

async function create(connectionId: string, config: ObjectStoreConfig, opt?: CallOptions): Promise<ObjectStoreState> {
	const result = await ajax.post(`connection/${connectionId}/obj`, configBody(config), { ...opt, noSnake: true, noCamel: true })
	return fromResponse(result)
}

async function update(connectionId: string, config: ObjectStoreConfig, opt?: CallOptions): Promise<ObjectStoreState> {
	const result = await ajax.post(`connection/${connectionId}/obj/${config.bucket}`, configBody(config), { ...opt, noSnake: true, noCamel: true })
	return fromResponse(result)
}

function remove(connectionId: string, name: string, opt?: CallOptions): Promise<void> {
	return ajax.delete(`connection/${connectionId}/obj/${name}`, null, opt)
}

export default { index, get, create, update, remove }
