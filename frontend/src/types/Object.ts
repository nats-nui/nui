export interface CnnObject {
    name: string
    bucket: string
    nuid: string
    size: number
    mtime: string
    chunks: number
    digest?: string
    description?: string
    headers?: Record<string, string[]>
    metadata?: Record<string, string>
    opts?: CnnObjectMetaOptions
    deleted?: boolean
}

export interface CnnObjectMetaOptions {
    link?: CnnObjectLink
    chunkSize?: number
}

export interface CnnObjectLink {
    bucket?: string
    name?: string
}
