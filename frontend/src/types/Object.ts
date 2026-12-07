export interface BucketObject {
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
    opts?: BucketObjectMetaOptions
    deleted?: boolean
}

export interface BucketObjectMetaOptions {
    link?: BucketObjectLink
    chunkSize?: number
}

export interface BucketObjectLink {
    bucket?: string
    name?: string
}
