import { FunctionComponent, useEffect, useState } from "react"
import cls from "./FileUploadCmp.module.css"

const OBJECT_TEXT_PREVIEW_MAX_SIZE = 256 * 1024



interface Props {
	blob: Blob
}

const FileUploadCmp: FunctionComponent<Props> = ({
	blob,
}) => {

	// HOOKS
	const url = useObjectUrl(blob)

	// RENDER
	if (!blob) return null
	let content: React.ReactNode = null
	const mimeType = blob.type

	if (mimeType.startsWith("image/")) {
		content = <ImagePreview url={url} />

	} else if (mimeType == "application/pdf") {
		content = <iframe className={cls.pdfPreview} src={url} />

	} else if (mimeType.startsWith("text/") || mimeType == "application/json" || mimeType == "application/xml") {
		content = <TextPreview blob={blob} />

	} else {
		content = <div className="jack-lbl-empty">
			NO PREVIEW AVAILABLE
		</div>
	}

	return <div className={cls.root}>
		{content}
	</div>
}

export default FileUploadCmp




interface ImagePreviewProps {
	url?: string
}

const ImagePreview: FunctionComponent<ImagePreviewProps> = ({
	url,
}) => {

	const [failed, setFailed] = useState(false)
	useEffect(() => setFailed(false), [url])

	if (!url) return <div className={cls.message}>
		PREPARING IMAGE ...
	</div>
	if (failed) return <div className={cls.message}>
		THE IMAGE COULD NOT BE DECODED.
	</div>

	return <img className={cls.imagePreview}
		src={url}
		onError={() => setFailed(true)}
	/>
}



interface TextPreviewProps {
	blob: Blob
}

const TextPreview: FunctionComponent<TextPreviewProps> = ({
	blob,
}) => {

	const [text, setText] = useState("")
	const [error, setError] = useState(false)
	const truncated = blob.size > OBJECT_TEXT_PREVIEW_MAX_SIZE

	useEffect(() => {
		let active = true
		setText("")
		setError(false)
		blob.slice(0, OBJECT_TEXT_PREVIEW_MAX_SIZE).text()
			.then(value => {
				if (active) setText(value)
			})
			.catch(() => {
				if (active) setError(true)
			})
		return () => {
			active = false
		}
	}, [blob])

	if (error) return <div className={cls.message}>
		The text content could not be decoded.
	</div>

	return <>
		{truncated && <div className={cls.message}>
			Showing the first {formatKiB(OBJECT_TEXT_PREVIEW_MAX_SIZE)} of this text file.
		</div>}
		<pre className={cls.textPreview}>
			{text}
		</pre>
	</>
}



function useObjectUrl(blob?: Blob): string {

	const [url, setUrl] = useState<string>(null)

	useEffect(() => {
		if (!blob) {
			setUrl(null)
			return
		}
		const nextUrl = URL.createObjectURL(blob)
		setUrl(nextUrl)
		return () => URL.revokeObjectURL(nextUrl)
	}, [blob])

	return url
}

function formatKiB(bytes: number): string {
	return `${bytes / 1024} KiB`
}

