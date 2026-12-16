import { FunctionComponent, useEffect, useState } from "react"
import cls from "./FileUploadCmp.module.css"

const OBJECT_TEXT_PREVIEW_MAX_SIZE = 256 * 1024



interface Props {
	blob: Blob
}

const TextPreview: FunctionComponent<Props> = ({
	blob,
}) => {

	// HOOKS
	const [text, setText] = useState("")
	const [error, setError] = useState(false)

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


	// RENDER
	const truncated = blob.size > OBJECT_TEXT_PREVIEW_MAX_SIZE

	if (error) return <div className={cls.message}>
		THE TEXT CONTENT COULD NOT BE DECODED.
	</div>

	return <div>
		{truncated && <div className={cls.message}>
			Showing the first {formatKiB(OBJECT_TEXT_PREVIEW_MAX_SIZE)} of this text file.
		</div>}
		<pre className={cls.textPreview}>
			{text}
		</pre>
	</div>
}

export default TextPreview

function formatKiB(bytes: number): string {
	return `${bytes / 1024} KiB`
}
