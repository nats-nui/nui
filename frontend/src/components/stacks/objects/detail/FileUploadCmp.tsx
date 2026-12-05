import { FunctionComponent, useEffect, useState } from "react"
import cls from "./FileUploadCmp.module.css"
import ImagePreview from "./ImagePreview"
import TextPreview from "./TextPreview"
import { CircularLoadingCmp } from "@priolo/jack"



interface Props {
	blob: Blob
}

const FileUploadCmp: FunctionComponent<Props> = ({
	blob,
}) => {

	// HOOKS
	const url = useObjectUrl(blob)

	// RENDER

	let content: React.ReactNode = null
	const mimeType = blob?.type

	if (!blob) {
		content = <div style={loadingBoxCss}>
			<CircularLoadingCmp style={{ width: 16, height: 16, color: "rgba(0,0,0,.3)" }} />
			<span className={cls.message}>LOADING ...</span>
		</div>

	} else if (mimeType.startsWith("image/")) {
		content = <ImagePreview url={url} />

	} else if (mimeType == "application/pdf") {
		content = <iframe
			className={cls.pdfPreview}
			src={url ? `${url}#toolbar=0&navpanes=0&scrollbar=0` : undefined}
		/>

	} else if (mimeType.startsWith("text/") || mimeType == "application/json" || mimeType == "application/xml") {
		content = <TextPreview blob={blob} />

	} else {
		content = <div className="jack-lbl-empty">
			NO PREVIEW AVAILABLE
		</div>
	}

	return <div className={mimeType == "application/pdf" ? `${cls.root} ${cls.pdfRoot}` : cls.root}>
		{content}
	</div>
}

export default FileUploadCmp

const loadingBoxCss: React.CSSProperties = {
	display: "flex",
	alignItems: "center",
	gap: 6,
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

