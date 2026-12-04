import KeyValueMap from "@/components/input/KeyValueMap"
import { ObjectStore } from "@/stores/stacks/objects/detail"
import { EDIT_STATE } from "@/types"
import { BucketObject } from "@/types/Object"
import { formatNumber } from "@/utils/string"
import { dateShow } from "@/utils/time"
import { Button, TextInput, TitleAccordion } from "@priolo/jack"
import { useStore } from "@priolo/jon"
import { ChangeEvent, FunctionComponent, useRef } from "react"
import FileUploadCmp from "./FileUploadCmp"



interface Props {
	store?: ObjectStore
}

const Form: FunctionComponent<Props> = ({
	store: objectSo,
}) => {

	// STORES
	const objectSa = useStore(objectSo)


	// HOOKS
	const fileInput = useRef<HTMLInputElement>(null)


	// HANDLERS
	const handleReplaceClick = () => fileInput.current?.click()

	const handleReplaceFile = (event: ChangeEvent<HTMLInputElement>) => {
		const file = event.target.files?.[0]
		if (file) objectSo.setUploadFile(file)
		event.target.value = ""
	}

	const handleChange = (patch: Partial<BucketObject>) => {
		objectSo.setObject({ ...objectSa.object, ...patch })
	}

	const handleHeadersChange = (items: Record<string, string>) => {
		const next = Object.fromEntries(
			Object.entries(items).map(([key, value]) => [
				key,
				value.split(",").map(item => item.trim()).filter(Boolean),
			]),
		)
		handleChange({ headers: next })
	}


	// RENDER
	if (!objectSa.object) return null
	const inRead = objectSa.editState == EDIT_STATE.READ
	const inNew = objectSa.editState == EDIT_STATE.NEW
	const headers = Object.entries(objectSa.object.headers ?? {})
	const metadata = Object.entries(objectSa.object.metadata ?? {})
	const headerValues = Object.fromEntries(headers.map(([key, values]) => [key, values.join(", ")]))
	const file = objectSa.uploadFile ?? objectSa.previewBlob

	return <div className="jack-lyt-form">

		<TitleAccordion title="BASE">

			<div className="lyt-v">
				<div className="jack-lbl-prop">NAME</div>
				<TextInput
					value={objectSa.object.name}
					onChange={name => handleChange({ name })}
					readOnly={!inNew}
				/>
			</div>

			<div className="lyt-v">
				<div className="jack-lbl-prop">DESCRIPTION</div>
				<TextInput
					multiline
					rows={2}
					value={objectSa.object.description ?? "--"}
					onChange={description => handleChange({ description })}
					readOnly={inRead}
				/>
			</div>

			<div className="item">
				<div className="jack-lbl-prop">NUID / DIGEST</div>
				<div className="jack-lbl-readonly" style={{ fontSize: 10 }}>{objectSa.object.nuid} / {objectSa.object.digest}</div>
			</div>

			<div className="lyt-h-props" style={{ marginTop: 10, marginBottom: 10 }}>
				<div className="item">
					<div className="jack-lbl-prop">SIZE</div>
					<div className="jack-lbl-readonly">{formatNumber(objectSa.object.size)}</div>
				</div>
				<div className="lbl-divider-v" />
				<div className="item">
					<div className="jack-lbl-prop">CHUNKS</div>
					<div className="jack-lbl-readonly">{formatNumber(objectSa.object.chunks)}</div>
				</div>
				<div className="lbl-divider-v" />
				<div className="item">
					<div className="jack-lbl-prop">MODIFIED</div>
					<div className="jack-lbl-readonly">{dateShow(objectSa.object.mtime, true)}</div>
				</div>
			</div>

		</TitleAccordion>

		{!!objectSa.object.opts && <TitleAccordion title="OPTIONS" open={false}>
			<div className="lyt-h-props" style={{ marginTop: 10, marginBottom: 10 }}>
				<div className="item">
					<div className="jack-lbl-prop">CHUNK SIZE</div>
					<div className="jack-lbl-readonly">{objectSa.object.opts?.chunkSize ?? 0}</div>
				</div>
				<div className="lbl-divider-v" />
				<div className="item">
					<div className="jack-lbl-prop">LINK BUCKET</div>
					<div className="jack-lbl-readonly">{objectSa.object.opts?.link?.bucket ?? "--"}</div>
				</div>
				<div className="lbl-divider-v" />
				<div className="item">
					<div className="jack-lbl-prop">LINK OBJECT</div>
					<div className="jack-lbl-readonly">{objectSa.object.opts?.link?.name ?? "--"}</div>
				</div>
			</div>
		</TitleAccordion>}

		{(!inRead || !!headers.length) && <TitleAccordion title="HEADERS" open={!inRead}>
			<KeyValueMap readOnly={inRead}
				placeholder="Values separated by comma"
				items={headerValues}
				onChange={handleHeadersChange}
			/>
		</TitleAccordion>}

		{(!inRead || !!metadata.length) && <TitleAccordion title="METADATA" open={!inRead}>
			<KeyValueMap readOnly={inRead}
				items={objectSa.object.metadata ?? {}}
				onChange={metadata => handleChange({ metadata })}
			/>
		</TitleAccordion>}

		<TitleAccordion title="PREVIEW">
			{objectSa.editState == EDIT_STATE.EDIT && <div >
				<input
					ref={fileInput}
					type="file"
					hidden
					onChange={handleReplaceFile}
				/>
				<Button style={{ textAlign: "center" }}
					children="REPLACE"
					onClick={handleReplaceClick}
				/>
			</div>}
			<FileUploadCmp blob={file} />
		</TitleAccordion>

	</div>
}

export default Form
