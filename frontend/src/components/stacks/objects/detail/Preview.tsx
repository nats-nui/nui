import { ObjectStore } from "@/stores/stacks/objects/detail"
import { OBJECT_TEXT_PREVIEW_MAX_SIZE } from "@/stores/stacks/objects/utils/preview"
import { CircularLoadingCmp, TitleAccordion } from "@priolo/jack"
import { useStore } from "@priolo/jon"
import { FunctionComponent, useEffect, useState } from "react"



interface Props {
	store?: ObjectStore
}

interface TextPreviewProps {
	blob: Blob
}

interface ImagePreviewProps {
	url?: string
	name?: string
}

const ImagePreview: FunctionComponent<ImagePreviewProps> = ({
	url,
	name,
}) => {

	const [failed, setFailed] = useState(false)

	useEffect(() => setFailed(false), [url])

	if (!url) return <PreviewMessage>Preparing image preview...</PreviewMessage>
	if (failed) return <PreviewMessage>The image could not be decoded.</PreviewMessage>

	return <div style={cssImageWrap}>
		<img
			src={url}
			alt={name ?? "Object preview"}
			style={cssImage}
			onError={() => setFailed(true)}
		/>
	</div>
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

	if (error) return <PreviewMessage>The text content could not be decoded.</PreviewMessage>

	return <>
		{truncated && <PreviewMessage>
			Showing the first {formatKiB(OBJECT_TEXT_PREVIEW_MAX_SIZE)} of this text file.
		</PreviewMessage>}
		<pre style={cssText}>{text}</pre>
	</>
}

const Preview: FunctionComponent<Props> = ({
	store,
}) => {

	const state = useStore(store)
	const previewBlob = state.previewBlob
	const previewUrl = useObjectUrl(
		state.previewKind == "image" || state.previewKind == "pdf"
			? previewBlob
			: null,
	)

	let content
	switch (state.previewState) {
		case "ready":
			switch (state.previewKind) {
				case "image":
					content = <ImagePreview
						url={previewUrl}
						name={state.object?.name}
					/>
					break
				case "pdf":
					content = previewUrl
						? <iframe
							src={previewUrl}
							title={`Preview of ${state.object?.name ?? "PDF"}`}
							style={cssPdf}
						/>
						: <PreviewMessage>Preparing PDF preview...</PreviewMessage>
					break
				case "text":
					content = <TextPreview blob={previewBlob} />
					break
			}
			break
		case "idle":
		case "loading":
			content = <div style={cssLoading}>
				<CircularLoadingCmp />
				<PreviewMessage>Loading preview...</PreviewMessage>
			</div>
			break
		case "empty":
			content = <PreviewMessage>This object is empty.</PreviewMessage>
			break
		case "error":
			content = <PreviewMessage>
				Unable to load the preview: {state.previewError}
			</PreviewMessage>
			break
		case "unavailable":
			content = <PreviewMessage>{state.previewError}</PreviewMessage>
			break
	}

	return <TitleAccordion title="PREVIEW">
		{content}
	</TitleAccordion>
}

export default Preview

interface PreviewMessageProps {
	children?: React.ReactNode
}

const PreviewMessage: FunctionComponent<PreviewMessageProps> = ({
	children,
}) => <div style={cssMessage}>{children}</div>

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

const cssImageWrap: React.CSSProperties = {
	display: "flex",
	justifyContent: "center",
	maxHeight: 420,
	overflow: "auto",
}

const cssImage: React.CSSProperties = {
	display: "block",
	maxWidth: "100%",
	objectFit: "contain",
}

const cssPdf: React.CSSProperties = {
	border: 0,
	height: 480,
	width: "100%",
}

const cssText: React.CSSProperties = {
	margin: 0,
	maxHeight: 420,
	overflow: "auto",
	padding: "8px 4px",
	whiteSpace: "pre-wrap",
	overflowWrap: "anywhere",
	fontFamily: "monospace",
	fontSize: 12,
}

const cssLoading: React.CSSProperties = {
	display: "flex",
	flexDirection: "column",
	alignItems: "center",
	padding: "12px 0",
}

const cssMessage: React.CSSProperties = {
	padding: "10px 4px",
	lineHeight: 1.4,
	opacity: .75,
}
