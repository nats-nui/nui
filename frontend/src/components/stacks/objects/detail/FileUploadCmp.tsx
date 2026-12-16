import { ObjectStore, PREVIEW_STATE } from "@/stores/stacks/objects/detail"
import { CircularLoadingCmp } from "@priolo/jack"
import { FunctionComponent, useEffect, useState } from "react"
import cls from "./FileUploadCmp.module.css"
import ImagePreview from "./ImagePreview"
import TextPreview from "./TextPreview"



interface Props {
	objectSo: ObjectStore,

}

const FileUploadCmp: FunctionComponent<Props> = ({
	objectSo,
}) => {

	const blob = objectSo.state.uploadFile ?? objectSo.state.previewBlob


	// HOOKS
	const [url, setUrl] = useState<string>(null)
	useEffect(() => {
		console.log("FileUploadCmp: blob changed", blob)
		if (!blob) {
			setUrl(null)
			return
		}
		const nextUrl = URL.createObjectURL(blob)
		setUrl(nextUrl)
		return () => URL.revokeObjectURL(nextUrl)
	}, [blob])


	// RENDER
	let content: React.ReactNode = null
	const mimeType = blob?.type
	const state = objectSo.state.previewState

	if (state == PREVIEW_STATE.LOADING) {
		content = <div style={loadingBoxCss}>
			<CircularLoadingCmp style={{ width: 16, height: 16, color: "rgba(0,0,0,.3)" }} />
			<span className={cls.message}>LOADING ...</span>
		</div>

	} else if (state == PREVIEW_STATE.ERROR) {
		content = <div className="jack-lbl-empty">
			NO PREVIEW AVAILABLE
		</div>
	
	} else if (!mimeType) {
		content = null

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
