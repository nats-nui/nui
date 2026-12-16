import { Placement, STORAGE } from "@/types/Stream"

export interface ObjectStoreRef {
	bucket: string
}

export interface ObjectStoreConfig extends ObjectStoreRef {
	description?: string
	maxAge?: number
	maxBytes?: number
	storage?: STORAGE
	numReplicas?: number
	placement?: Placement
	compression?: boolean
	metadata?: Record<string, string>
}

export interface ObjectStoreState extends ObjectStoreRef {
	description: string
	ttl: number
	storageType: STORAGE
	replicas: number
	sealed: boolean
	size: number
	backingStore: string
	metadata: Record<string, string> | null
	compressed: boolean
	config: ObjectStoreConfig | null
}
