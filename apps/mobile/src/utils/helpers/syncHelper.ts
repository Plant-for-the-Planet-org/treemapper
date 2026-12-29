import moment from "moment";
import { BodyPayload, InterventionData, QuaeBody, SampleTree } from "src/types/interface/slice.interface";
import { setUpIntervention } from "./formHelper/selectIntervention";
import { appRealm } from "src/db/RealmProvider";
import { RealmSchema } from "src/types/enum/db.enum";
import { FormElement } from "src/types/interface/form.interface";
import { updateFilePath } from "./fileSystemHelper";
import { parseAccuracy } from "src/gps/provenance";
import { plannedTreePlantingDate } from "./interventionHelper/plannedTreeDate";
import { getWaitingSite } from "src/sites/waitingSites";


const postTimeConvertor = (t: number) => {
    return moment(t).format('YYYY-MM-DD')
}

// deviceLocation is stored as a JSON string on the history row. Send the
// object, as the status event already did, not the string.
const parseDeviceLocation = (value: string) => {
    try {
        return value ? JSON.parse(value) : undefined
    } catch {
        return undefined
    }
}

// Remeasurements are filed against the tree's server id. Until the tree itself
// has uploaded there is none, and the PUT would go to /intervention//remeasure
// and be quarantined as a server rejection. Wait for a later pass instead.
const treeNotUploaded = (d: SampleTree | null): BodyPayload | null => {
    if (!d) return { pData: null, message: 'Tree record missing in local DB', fixRequired: 'UNKNOWN', error: '' }
    if (!d.sloc_id) return { pData: null, message: 'Tree not uploaded yet', fixRequired: 'NO', error: '' }
    return null
}


// What the sync sends, and what waits for a person. INCOMPLETE_DATA only says that
// a downloaded record has gaps, so a visit on it goes out like any other.
const UNSENT = 'status != "SYNCED" AND is_complete == true'
export const SENDABLE_FILTER = `${UNSENT} AND (fix_required == "NO" OR fix_required == "INCOMPLETE_DATA")`
export const NEEDS_FIX_FILTER = `${UNSENT} AND fix_required != "NO" AND fix_required != "INCOMPLETE_DATA"`

// A site drawn offline goes up before the records in it. If it could not, they wait:
// the server refuses a record in a site it does not know, and a refused record needs
// a person to fix it.
const siteNotUploaded = (i: InterventionData | null): BodyPayload | null =>
    getWaitingSite(appRealm, i?.site_id)
        ? { pData: null, message: 'Site not uploaded yet', fixRequired: 'NO', error: '' }
        : null

export const postDataConvertor = (d: InterventionData[]) => {
    const quae: QuaeBody[] = []
    d.forEach(el => {
        // Planned interventions already exist on the server (created on web).
        // They are not created again, only "recorded" with the field data.
        if (el.is_planned) {
            if (el.sample_trees.length > 0) {
                quae.push({
                    type: 'plannedTree',
                    priority: 1,
                    nextStatus: 'SYNCED',
                    p1Id: el.intervention_id,
                    p2Id: el.sample_trees[0].tree_id,
                })
            }
            return
        }
        if (el.intervention_key === 'single-tree-registration') {
            // A single tree record with no tree cannot be uploaded, and reading
            // sample_trees[0] on it would throw inside the render that builds
            // this queue, taking the home screen down with it.
            if (el.sample_trees.length === 0) return
            if (el.hid === '') {
                quae.push({
                    type: 'singleTree',
                    priority: 1,
                    nextStatus: 'PENDING_TREE_IMAGE',
                    p1Id: el.intervention_id,
                    p2Id: el.sample_trees[0].tree_id,
                })
            }
            if (el.status === 'PENDING_TREE_IMAGE') {
                quae.push({
                    type: 'treeImage',
                    priority: 3,
                    nextStatus: 'SYNCED',
                    p1Id: el.intervention_id,
                    p2Id: el.sample_trees[0].tree_id,
                })
            }
            if (el.sample_trees[0].status === 'REMEASUREMENT_DATA_UPLOAD') {
                quae.push({
                    type: 'remeasurementData',
                    priority: 1,
                    nextStatus: 'SYNCED',
                    p1Id: el.intervention_id,
                    p2Id: el.sample_trees[0].tree_id,
                })
            }
            if (el.sample_trees[0].status === 'REMEASUREMENT_EVENT_UPDATE') {
                quae.push({
                    type: 'remeasurementStatus',
                    priority: 1,
                    nextStatus: 'SYNCED',
                    p1Id: el.intervention_id,
                    p2Id: el.sample_trees[0].tree_id,
                })
            }
            // Nothing to upload, but without it the record never reaches SYNCED. Not
            // before the tree itself is uploaded: it marks the whole record as sent.
            if (el.hid !== '' && el.sample_trees[0].status === 'SKIP_REMEASUREMENT') {
                quae.push({
                    type: 'skipRemeasurement',
                    priority: 1,
                    nextStatus: 'SYNCED',
                    p1Id: el.intervention_id,
                    p2Id: el.sample_trees[0].tree_id,
                })
            }
        } else {
            if (el.hid === '') {
                quae.push({
                    type: 'intervention',
                    priority: 1,
                    nextStatus: el.sample_trees.length !== 0 ? 'PENDING_SAMPLE_TREE' : 'SYNCED',
                    p1Id: el.intervention_id,
                })
            }
            el.sample_trees.forEach(trees => {
                if (trees.status === 'REMEASUREMENT_DATA_UPLOAD') {
                    quae.push({
                        type: 'remeasurementData',
                        priority: 1,
                        nextStatus: 'SYNCED',
                        p1Id: el.intervention_id,
                        p2Id: trees.tree_id,
                    })
                }
                if (trees.status === 'REMEASUREMENT_EVENT_UPDATE') {
                    quae.push({
                        type: 'remeasurementStatus',
                        priority: 1,
                        nextStatus: 'SYNCED',
                        p1Id: el.intervention_id,
                        p2Id: trees.tree_id,
                    })
                }
                if (trees.status === 'SKIP_REMEASUREMENT') {
                    // Resolved locally (no upload) by the sync handler; needed so the
                    // parent intervention can reach SYNCED. See handleSkipRemeasurement.
                    quae.push({
                        type: 'skipRemeasurement',
                        priority: 1,
                        nextStatus: 'SYNCED',
                        p1Id: el.intervention_id,
                        p2Id: trees.tree_id,
                    })
                }
                // Measuring one tree sets the whole record to PENDING_REMEASUREMENT_SYNC,
                // also when a tree next to it still has to be uploaded.
                if ((el.status === 'PENDING_SAMPLE_TREE' || el.status === 'PENDING_REMEASUREMENT_SYNC')
                    && el.hid !== '' && trees.sloc_id === '') {
                    quae.push({
                        type: 'sampleTree',
                        priority: 2,
                        nextStatus: 'PENDING_TREE_IMAGE',
                        p1Id: el.intervention_id,
                        p2Id: trees.tree_id,
                    })
                }
                if (trees.status === 'PENDING_TREE_IMAGE') {
                    quae.push({
                        type: 'treeImage',
                        priority: 3,
                        nextStatus: 'SYNCED',
                        p1Id: el.intervention_id,
                        p2Id: trees.tree_id,
                    })
                }
            });
        }
    });
    return quae
}

export const getPostBody = async (r: QuaeBody): Promise<BodyPayload> => {
    if (r.type === 'intervention') {
        const InterventionD = appRealm.objectForPrimaryKey<InterventionData>(RealmSchema.Intervention, r.p1Id);
        const waiting = siteNotUploaded(InterventionD)
        if (waiting) return waiting
        return convertInterventionBody(JSON.parse(JSON.stringify(InterventionD)))
    }
    if (r.type === 'singleTree') {
        const SingleTree = appRealm.objectForPrimaryKey<InterventionData>(RealmSchema.Intervention, r.p1Id);
        const waiting = siteNotUploaded(SingleTree)
        if (waiting) return waiting
        return convertTreeToBody(JSON.parse(JSON.stringify(SingleTree)), JSON.parse(JSON.stringify(SingleTree.sample_trees[0])))
    }
    if (r.type === 'plannedTree') {
        const Intervention = appRealm.objectForPrimaryKey<InterventionData>(RealmSchema.Intervention, r.p1Id);
        const TreeDetails = appRealm.objectForPrimaryKey<SampleTree>(RealmSchema.TreeDetail, r.p2Id);
        // A missing Realm record cannot heal on retry; flag it so the sync
        // loop quarantines the intervention instead of retrying forever.
        if (!Intervention || !TreeDetails) {
            return { pData: null, message: 'Planned tree record missing in local DB', fixRequired: 'UNKNOWN', error: '' }
        }
        return convertPlannedTreeToBody(JSON.parse(JSON.stringify(Intervention)), JSON.parse(JSON.stringify(TreeDetails)))
    }
    if (r.type === 'sampleTree') {
        const TreeDetails = appRealm.objectForPrimaryKey<SampleTree>(RealmSchema.TreeDetail, r.p2Id);
        if (!TreeDetails) {
            return { pData: null, message: 'Sample tree record missing in local DB', fixRequired: 'UNKNOWN', error: '' }
        }
        const Intervention = appRealm.objectForPrimaryKey<InterventionData>(RealmSchema.Intervention, TreeDetails.intervention_id);
        if (!Intervention) {
            return { pData: null, message: 'Parent intervention missing in local DB', fixRequired: 'UNKNOWN', error: '' }
        }
        // Parent intervention not uploaded yet: resolved by a later sync pass,
        // so fixRequired stays "NO" (retryable, not corrupt).
        if (Intervention.location_id === '') {
            return { pData: null, message: 'Parent intervention not uploaded yet', fixRequired: 'NO', error: '' }
        }
        return convertTreeToBody(Intervention, TreeDetails)
    }
    if (r.type === 'treeImage') {
        try {
            const TreeDetails = appRealm.objectForPrimaryKey<SampleTree>(RealmSchema.TreeDetail, r.p2Id);
            if (!TreeDetails) {
                return { pData: null, message: 'Tree record missing in local DB', fixRequired: 'UNKNOWN', error: '' }
            }
            // Tree not uploaded yet: a later sync pass resolves this (retryable).
            if (TreeDetails.sloc_id === '') {
                return { pData: null, message: 'Tree not uploaded yet', fixRequired: 'NO', error: '' }
            }
            const body = {
                // Empty for a tree without a photo.
                imageFile: TreeDetails.image_url ? updateFilePath(TreeDetails.image_url) : '',
                locationId: TreeDetails.tree_type === 'sample' ? TreeDetails.sloc_id : TreeDetails.parent_id,
                imageId: TreeDetails.image_data?.coordinateID ?? '',
                treeServerId: TreeDetails.sloc_id
            };
            return { pData: body, message: '', fixRequired: "NO", error: "" }
        } catch (error) {
            return { pData: null, message: 'Image process failed.', fixRequired: "UNKNOWN", error: JSON.stringify(error) }
        }
    }
    return { pData: null, message: '', fixRequired: "NO", error: "" }
}


export const getRemeasurementBody = async (r: QuaeBody): Promise<BodyPayload> => {
    if (r.type === 'remeasurementData') {
        const TreeDetails = appRealm.objectForPrimaryKey<SampleTree>(RealmSchema.TreeDetail, r.p2Id);
        const pending = treeNotUploaded(TreeDetails)
        if (pending) return pending
        return convertRemeasurementBody(TreeDetails)
    }
    if (r.type === 'remeasurementStatus') {
        const TreeDetails = appRealm.objectForPrimaryKey<SampleTree>(RealmSchema.TreeDetail, r.p2Id);
        const pending = treeNotUploaded(TreeDetails)
        if (pending) return pending
        return convertRemeasurementStatus(TreeDetails)
    }
    return { pData: null, message: '', fixRequired: "NO", error: "" }
}

export const convertInterventionBody = (d: InterventionData): BodyPayload => {
    try {
        const metaData = JSON.parse(d.meta_data);
        const additionalDataConvert = handleAdditionalData([...d.additional_data, ...d.form_data])
        const finalMeta = {
            app: {
                ...metaData.app
            },
            public: {
                ...additionalDataConvert.publicAdd,
                ...metaData.public
            },
            private: {
                ...additionalDataConvert.privateAdd,
                ...metaData.private
            }
        }
        const interventionForm = setUpIntervention(d.intervention_key)
        const postData: any = {
            clientId: d.intervention_id,
            type: d.intervention_type,
            captureMode: "on-site",
            deviceLocation: metaData.app.deviceLocation,
            geometry: {
                type: d.location.type,
                coordinates: d.location.type === 'Point' ? JSON.parse(d.location.coordinates)[0] : [JSON.parse(d.location.coordinates)]
            },
            registrationDate: postTimeConvertor(Date.now()),
            metadata: finalMeta,
        }
        if (d.project_id) {
            postData.plantProject = d.project_id
        }
        if (d.site_id && d.site_id !== 'other') {
            postData.plantProjectSite = d.site_id
        }
        if (interventionForm.species_required) {
            const planted_species = d.planted_species.map(el => {
                const species: any = {}
                species.treeCount = el.count
                if (el.guid == "unknown") {
                    species.otherSpecies = "Unknown"
                } else {
                    species.scientificSpecies = el.guid
                }
                return species;
            })
            postData.plantedSpecies = planted_species
        }
        postData.interventionStartDate = postTimeConvertor(d.intervention_date)
        if (d.intervention_end_date) {
            postData.interventionEndDate = postTimeConvertor(d.intervention_end_date)
        } else {
            postData.interventionEndDate = postTimeConvertor(d.intervention_date)
        }
        if (d.sample_trees.length > 0) {
            postData.sampleTreeCount = d.sample_trees.length
        }
        return { pData: postData, message: "", fixRequired: 'NO', error: "" }
    } catch (error) {
        return { pData: null, message: "Unknown error ocurred, please check the data ", fixRequired: 'UNKNOWN', error: JSON.stringify(error) }
    }

}

export const convertTreeToBody = (i: InterventionData, d: SampleTree): BodyPayload => {
    try {
        const metaData = JSON.parse(i.meta_data);
        const additionalDataConvert = handleAdditionalData([...i.additional_data, ...i.form_data])
        const finalMeta = {
            app: {
                ...metaData.app
            },
            public: {
                ...additionalDataConvert.publicAdd,
                ...metaData.public
            },
            private: {
                ...additionalDataConvert.privateAdd,
                ...metaData.private
            }
        }
        const postData: any = {
            // The same on every try, so the server can tell a repeat from a new
            // tree when its answer got lost. A single tree is one record on the
            // server, a sample tree is a row of its own.
            clientId: d.tree_type === 'sample' ? d.tree_id : i.intervention_id,
            type: i.intervention_type === 'single-tree-registration' ? 'single-tree-registration' : 'sample-tree-registration',
            captureMode: "on-site",
            deviceLocation: metaData.app.deviceLocation,
            geometry: {
                type: 'Point',
                coordinates: [d.longitude, d.latitude]
            },
            registrationDate: postTimeConvertor(Date.now()),
            metadata: withTreeLocationAccuracy(finalMeta, d),
            measurements: {
                height: d.specie_height,
                width: d.specie_diameter
            },
        }
        postData.interventionStartDate = postTimeConvertor(i.intervention_date)
        postData.interventionEndDate = postTimeConvertor(i.intervention_end_date || i.intervention_date)

        if (i.project_id) {
            postData.plantProject = i.project_id
        }

        if (i.site_id && i.site_id !== 'other') {
            postData.plantProjectSite = i.site_id
        }
        if (d.species_guid == "unknown") {
            postData.otherSpecies = "Unknown"
        } else {
            postData.scientificSpecies = d.species_guid
        }

        if (d.tree_type === 'sample') {
            postData.parent = i.location_id
        }
        if (d.tag_id) {
            postData.tag = d.tag_id
        }
        return { pData: postData, message: "", fixRequired: 'NO', error: "" }
    } catch (error) {
        return { pData: null, message: "Unknown error occurred, please check the data ", fixRequired: 'UNKNOWN', error: JSON.stringify(error) }
    }
}


/**
 * Builds the payload to "record" a planned single-tree intervention.
 *
 * The intervention + species already exist on the server (created on web),
 * so we only send what the field worker captured. Routing fields
 * (projectId, interventionId, treeId) and the local imageFile path travel
 * on pData; the sync handler strips them before building the request body
 * and uploads the image separately.
 */
export const convertPlannedTreeToBody = (i: InterventionData, d: SampleTree): BodyPayload => {
    try {
        const metaData = i.meta_data ? JSON.parse(i.meta_data) : {}
        const additionalDataConvert = handleAdditionalData([...i.additional_data, ...i.form_data])
        const finalMeta = {
            app: {
                ...metaData.app
            },
            public: {
                ...additionalDataConvert.publicAdd,
                ...metaData.public
            },
            private: {
                ...additionalDataConvert.privateAdd,
                ...metaData.private
            }
        }
        const postData: any = {
            projectId: i.project_id,
            interventionId: i.intervention_id,
            treeId: d.tree_id,
            geometry: {
                type: 'Point',
                coordinates: [d.longitude, d.latitude]
            },
            measurements: {
                height: d.specie_height,
                width: d.specie_diameter,
            },
            // The day alone, like every other record: the server sends a time back
            // without its zone, which moved an early morning in Asia to the day before.
            plantingDate: postTimeConvertor(plannedTreePlantingDate(i, d)),
            metadata: withTreeLocationAccuracy(finalMeta, d),
        }
        if (d.tag_id) {
            postData.tag = d.tag_id
        }
        if (metaData.app && metaData.app.deviceLocation) {
            postData.deviceLocation = metaData.app.deviceLocation
        }
        if (d.image_url) {
            postData.imageFile = updateFilePath(d.image_url)
        }
        return { pData: postData, message: "", fixRequired: 'NO', error: "" }
    } catch (error) {
        return { pData: null, message: "Unknown error occurred, please check the data ", fixRequired: 'UNKNOWN', error: JSON.stringify(error) }
    }
}


// The tree's own location accuracy, for the server's tree.accuracy column.
//
// Sent inside metadata.app rather than as a field of its own on purpose. The
// planned-tree endpoint validates with forbidNonWhitelisted, so a new top-level
// field would be a 400 from any server that predates it, and a 4xx quarantines
// the record as Fix Required. Every server version accepts metadata, so an old
// one stores this and a new one also copies it into the column.
const withTreeLocationAccuracy = (finalMeta: any, d: SampleTree) => {
    const accuracy = parseAccuracy(d.location_accuracy)
    if (accuracy === null) return finalMeta
    return { ...finalMeta, app: { ...finalMeta.app, locationAccuracy: accuracy } }
}

const handleAdditionalData = (aData: FormElement[]) => {
    const privateAdd = {}
    const publicAdd = {}
    aData.forEach(el => {
        if (el.visibility === 'private') {
            privateAdd[el.key] = {
                "key": el.key,
                "originalKey": el.element_id,
                "value": el.value,
                "label": el.label,
                "type": el.type,
                "unit": el.unit,
                "visibility": "private",
                "dataType": el.data_type,
                "elementType": "additionalData"
            };
        }
        if (el.visibility === 'public') {
            publicAdd[el.key] = {
                "key": el.key,
                "originalKey": el.element_id,
                "value": el.value,
                "label": el.label,
                "type": el.type,
                "unit": el.unit,
                "visibility": "public",
                "dataType": el.data_type,
                "elementType": "additionalData"
            };
        }
    })
    return { privateAdd, publicAdd }
}

// The proximity check stored with a remeasurement (verdict, distance, the
// range allowed and the GPS accuracy), looked up by key because older records
// do not have it. Rides in metadata.app, which every server version stores.
const readProximity = (history: { additionalDetails: { key: string; value: string }[] }) => {
    const entry = history.additionalDetails.find(el => el.key === 'proximity')
    if (!entry) return {}
    try {
        return { proximity: JSON.parse(entry.value) }
    } catch {
        return {}
    }
}

export const convertRemeasurementBody = async (d: SampleTree): Promise<BodyPayload> => {
    try {
        const getHistory = d.history.find(el => el.dataStatus === 'REMEASUREMENT_DATA_UPLOAD')
        if (!getHistory) {
            return { pData: null, message: 'Remeasurement entry missing on this tree', fixRequired: 'UNKNOWN', error: '' }
        }
        const postData: any = {
            "type": "measurement",
            "eventDate": postTimeConvertor(getHistory.eventDate),
            // The size noted at this visit. The tree itself can have a newer one by now.
            "measurements": {
                "height": getHistory.height || d.specie_height,
                "width": getHistory.diameter || d.specie_diameter,
            },
            "metadata": getHistory.additionalDetails.length > 0 ? {
                "public": {
                    comment: getHistory.additionalDetails[0].value,
                },
                "app": {
                    deviceLocation: parseDeviceLocation(getHistory.additionalDetails[1].value),
                    ...readProximity(getHistory),
                },
                "private": {
                    withinRange: getHistory.additionalDetails[2].value,
                }
            } : {}
        }
        // Image is uploaded by file path (presigned URL) to the new backend.
        // Use the photo recorded on this history entry, not the tree's current
        // image_url, which is shared state a later edit can change.
        if (getHistory.imageUrl) {
            postData.imageFile = updateFilePath(getHistory.imageUrl);
        }

        return { pData: postData, message: "", fixRequired: 'NO', error: "", historyID: getHistory.history_id, treeID: d.sloc_id }
    } catch (error) {
        return { pData: null, message: "Unknown error ocurred, please check the data ", fixRequired: 'UNKNOWN', error: JSON.stringify(error) }
    }
}


export const convertRemeasurementStatus = async (d: SampleTree): Promise<BodyPayload> => {
    try {
        const getHistory = d.history.find(el => el.dataStatus === 'REMEASUREMENT_EVENT_UPDATE')
        if (!getHistory) {
            return { pData: null, message: 'Remeasurement entry missing on this tree', fixRequired: 'UNKNOWN', error: '' }
        }
        const postData: any = {
            "type": "status",
            "eventDate": postTimeConvertor(getHistory.eventDate || Date.now()),
            "statusReason": getHistory.statusReason || '',
            "status": "dead",
            "metadata": getHistory.additionalDetails.length > 0 ? {
                "public": {
                    comment: getHistory.additionalDetails[0].value,
                },
                "app": {
                    deviceLocation: parseDeviceLocation(getHistory.additionalDetails[1].value),
                    ...readProximity(getHistory),
                },
                "private": {
                    withinRange: getHistory.additionalDetails[2].value,
                }
            } : {}
        }
        return { pData: postData, message: "", fixRequired: 'NO', error: "", historyID: getHistory.history_id, treeID: d.sloc_id }
    } catch (error) {
        return { pData: null, message: "Unknown error ocurred, please check the data ", fixRequired: 'UNKNOWN', error: JSON.stringify(error) }
    }
}
