import DownloadIcon from "@/icons/DownloadIcon"
import { ObjectStore } from "@/stores/stacks/objects/detail"
import { EDIT_STATE } from "@/types"
import { Button, OptionsCmp } from "@priolo/jack"
import { useStore } from "@priolo/jon"
import { FunctionComponent } from "react"



interface Props {
	store?: ObjectStore
}

const Actions: FunctionComponent<Props> = ({
	store,
}) => {

	const state = useStore(store)
	const handleDownload = () => store.download()
	const handleDelete = () => store.delete()
	const handleEdit = () => store.edit()
	const handleSave = () => store.save()
	const handleCancel = () => store.restore()

	if (!state.object) return null

	if (state.editState != EDIT_STATE.READ) return <>
		<div style={{ flex: 1 }} />
		<Button
			children="SAVE"
			onClick={handleSave}
		/>
		<Button
			children="CANCEL"
			onClick={handleCancel}
		/>
	</>

	return <>
		<OptionsCmp
			style={{ marginLeft: 5 }}
			store={store}
		/>
		<div style={{ flex: 1 }} />
		<Button onClick={handleEdit}>
			EDIT
		</Button>
		<Button onClick={handleDownload}>
			<DownloadIcon style={{ width: 13, height: 13, marginRight: 4 }} />
			DOWNLOAD
		</Button>
		<Button onClick={handleDelete}>
			DELETE
		</Button>
	</>
}

export default Actions
