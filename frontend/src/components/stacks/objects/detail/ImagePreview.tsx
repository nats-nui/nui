import { FunctionComponent, useEffect, useRef, useState } from "react"
import cls from "./FileUploadCmp.module.css"



interface Props {
	url?: string
}

type ImageStatus = "loading" | "loaded" | "error"

const ImagePreview: FunctionComponent<Props> = ({
	url,
}) => {

	// HOOKS
	const [status, setStatus] = useState<ImageStatus>("loading")
	const imgRef = useRef<HTMLImageElement>(null)
	useEffect(() => {
		setStatus("loading")
	}, [url])


	// RENDER

	if (!url) return <div className={cls.message}>PREPARING IMAGE ...</div>
	if (status == "error") return <div className={cls.message}>THE IMAGE COULD NOT BE DECODED.</div>

	return <>
		{status == "loading" && <div className={cls.message}>LOADING IMAGE...</div>}

		<img
			ref={imgRef}
			className={cls.imagePreview}
			style={status == "loading" ? { display: "none" } : undefined}
			src={url}
			onLoad={() => setStatus("loaded")}
			onError={() => setStatus("error")}
		/>
	</>
}

export default ImagePreview
