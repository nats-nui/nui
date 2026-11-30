import KeyValueMap from "@/components/input/KeyValueMap"
import { ObjectStore } from "@/stores/stacks/objects/detail"
import { EDIT_STATE } from "@/types"
import { formatNumber } from "@/utils/string"
import { dateShow } from "@/utils/time"
import { NumberInput, TextInput, TitleAccordion } from "@priolo/jack"
import { useStore } from "@priolo/jon"
import { FunctionComponent } from "react"
import Preview from "./Preview"



interface Props {
	store?: ObjectStore
}

interface ReadOnlyRowProps {
	label: string
	value?: React.ReactNode
}

const ReadOnlyRow: FunctionComponent<ReadOnlyRowProps> = ({
	label,
	value,
}) => <div className="lyt-v">
	<div className="jack-lbl-prop">{label}</div>
	<div className="jack-lbl-readonly" style={{ overflowWrap: "anywhere" }}>
		{value ?? "--"}
	</div>
</div>

const Form: FunctionComponent<Props> = ({
	store,
}) => {

	const state = useStore(store)
	const object = store.getEditableObject()
	if (!object) return null

	const inRead = state.editState == EDIT_STATE.READ
	const headers = Object.entries(object.headers ?? {})
	const metadata = Object.entries(object.metadata ?? {})
	const headerValues = Object.fromEntries(
		headers.map(([key, values]) => [key, values.join(", ")]),
	)

	const handleChange = (patch: Partial<typeof object>) => store.updateDraft(patch)
	const handleHeadersChange = (items: Record<string, string>) => {
		const next = Object.fromEntries(
			Object.entries(items).map(([key, value]) => [
				key,
				value.split(",").map(item => item.trim()).filter(Boolean),
			]),
		)
		handleChange({ headers: next })
	}
	const handleOptionsChange = (patch: Partial<NonNullable<typeof object.opts>>) => {
		handleChange({
			opts: {
				...object.opts,
				...patch,
			},
		})
	}
	const handleLinkChange = (patch: Partial<NonNullable<typeof object.opts>["link"]>) => {
		handleOptionsChange({
			link: {
				...object.opts?.link,
				...patch,
			},
		})
	}

	return <div className="jack-lyt-form">
		<TitleAccordion title="BASE">
			<div className="lyt-v">
				<div className="jack-lbl-prop">NAME</div>
				<TextInput
					value={object.name}
					onChange={name => handleChange({ name })}
					readOnly={inRead}
				/>
			</div>
			<ReadOnlyRow label="BUCKET" value={object.bucket} />
			<div className="lyt-v">
				<div className="jack-lbl-prop">DESCRIPTION</div>
				<TextInput
					multiline
					rows={2}
					value={object.description ?? ""}
					onChange={description => handleChange({ description })}
					readOnly={inRead}
				/>
			</div>
		</TitleAccordion>

		<TitleAccordion title="STORAGE">
			<div className="lyt-h-props">
				<div className="item">
					<ReadOnlyRow label="SIZE" value={formatNumber(object.size)} />
				</div>
				<div className="lbl-divider-v" />
				<div className="item">
					<ReadOnlyRow label="CHUNKS" value={formatNumber(object.chunks)} />
				</div>
			</div>
			<ReadOnlyRow label="MODIFIED" value={dateShow(object.mtime)} />
			<ReadOnlyRow label="NUID" value={object.nuid} />
			<ReadOnlyRow label="DIGEST" value={object.digest} />
		</TitleAccordion>

		{(!inRead || !!object.opts) && <TitleAccordion title="OPTIONS" open={!inRead}>
			{inRead ? <>
				<ReadOnlyRow label="CHUNK SIZE" value={object.opts?.chunkSize ? formatNumber(object.opts.chunkSize) : null} />
				{!!object.opts?.link && <>
					<ReadOnlyRow label="LINK BUCKET" value={object.opts.link.bucket} />
					<ReadOnlyRow label="LINK OBJECT" value={object.opts.link.name} />
				</>}
			</> : <>
				<div className="lyt-v">
					<div className="jack-lbl-prop">CHUNK SIZE</div>
					<NumberInput
						value={object.opts?.chunkSize ?? 0}
						onChange={chunkSize => handleOptionsChange({ chunkSize: Number(chunkSize) })}
						min={0}
					/>
				</div>
				<div className="lyt-v">
					<div className="jack-lbl-prop">LINK BUCKET</div>
					<TextInput
						value={object.opts?.link?.bucket ?? ""}
						onChange={bucket => handleLinkChange({ bucket })}
					/>
				</div>
				<div className="lyt-v">
					<div className="jack-lbl-prop">LINK OBJECT</div>
					<TextInput
						value={object.opts?.link?.name ?? ""}
						onChange={name => handleLinkChange({ name })}
					/>
				</div>
			</>}
		</TitleAccordion>}

		{(!inRead || !!headers.length) && <TitleAccordion title="HEADERS" open={!inRead}>
			{inRead
				? headers.map(([key, values]) =>
					<ReadOnlyRow
						key={key}
						label={key}
						value={values.join(", ")}
					/>
				)
				: <KeyValueMap
					items={headerValues}
					placeholder="Values separated by comma"
					onChange={handleHeadersChange}
				/>
			}
		</TitleAccordion>}

		{(!inRead || !!metadata.length) && <TitleAccordion title="METADATA" open={!inRead}>
			{inRead
				? metadata.map(([key, value]) =>
					<ReadOnlyRow
						key={key}
						label={key}
						value={value}
					/>
				)
				: <KeyValueMap
					items={object.metadata ?? {}}
					onChange={metadata => handleChange({ metadata })}
				/>
			}
		</TitleAccordion>}

		<Preview store={store} />
	</div>
}

export default Form
