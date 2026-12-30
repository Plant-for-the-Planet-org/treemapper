import { useRealm, Realm } from '@realm/react'
import { RealmSchema } from 'src/types/enum/db.enum'
import { DropdownData, IScientificSpecies } from 'src/types/interface/app.interface'
import { History, InterventionData, Inventory, PlantedSpecies, RegisterFormSliceInitialState, SampleTree } from 'src/types/interface/slice.interface'
import { createNewInterventionFolder } from 'src/utils/helpers/fileManagementHelper'
import useLogManagement from './useLogManagement'
import { deleteDraftsInWrite } from './useMapDraft'
import { FormElement } from 'src/types/interface/form.interface'
import { FIX_REQUIRED, INTERVENTION_STATUS, LAST_SCREEN } from 'src/types/type/app.type'
import { isAllRemeasurementDone } from 'src/utils/helpers/remeasurementHelper'
import { useToast } from 'react-native-toast-notifications'
import { useDispatch } from 'react-redux'
import { File } from 'expo-file-system';
import { updateImageSize } from 'src/store/slice/appStateSlice'
import { v4 as uuid } from 'uuid'
import { slugifyLabel } from 'src/utils/helpers/formHelper/slugifyLabel'
import { LocationMetaEntry, LocationProvenance } from 'src/gps/provenance'
import { findOwnRecord, isOnServer, mergeServerRecord, statusFromTrees, takeOverVisits, UNSENT_VISIT } from 'src/utils/helpers/interventionHelper/storedRecord'

// The stored shape of one metadata entry, shared by every writer below so a
// GPS entry and a typed one look the same to the sync and the review screen.
const buildMetaEntry = (label: string, value: string, visibility: 'public' | 'private') => {
  const key = slugifyLabel(label)
  return {
    key,
    originalKey: key,
    value,
    label,
    type: 'input',
    unit: '',
    visibility,
    dataType: 'string',
    elementType: 'metaData',
  }
}

const useInterventionManagement = () => {
  const realm = useRealm()
  const { addNewLog } = useLogManagement()
  const toast = useToast()
  const dispatch = useDispatch()
  const initializeIntervention = async (
    intervention: RegisterFormSliceInitialState,
  ): Promise<boolean> => {
    const result = await createNewInterventionFolder(intervention.form_id)
    if (result.hasError) {
      addNewLog({
        logType: 'INTERVENTION',
        message: 'Error occurred while creating Intervention folder ' + intervention.form_id,
        logLevel: 'error',
        statusCode: '',
        logStack: result.msg
      })
      return false
    }
    const data: InterventionData = {
      form_id: intervention.form_id,
      intervention_id: intervention.form_id,
      location_id: '',
      intervention_key: intervention.key,
      intervention_title: intervention.title,
      intervention_date: intervention.intervention_date,
      project_id: intervention.project_id,
      project_name: intervention.project_name,
      site_id: intervention.site_id,
      site_name: intervention.site_name,
      location_type: intervention.location_type,
      location: {
        'type': `${intervention.location_type}`,
        coordinates: ''
      },
      image: '',
      image_data: [],
      has_species: intervention.species_required,
      has_sample_trees: intervention.has_sample_trees,
      sample_trees: [],
      is_complete: false,
      intervention_type: intervention.key,
      form_data: [],
      additional_data: [],
      meta_data: intervention.meta_data,
      status: 'INITIALIZED',
      hid: '',
      coords: {
        type: 'Point',
        coordinates: []
      },
      entire_site: intervention.entire_site_selected,
      last_screen: 'FORM',
      planted_species: [],
      locate_tree: '',
      remeasurement_required: false,
      next_measurement_date: 0,
      intervention_end_date: 0,
      fix_required: 'NO'
    }
    try {
      realm.write(() => {
        realm.create(
          RealmSchema.Intervention,
          data,
          Realm.UpdateMode.All,
        )
      })
      addNewLog({
        logType: 'INTERVENTION',
        message: 'New intervention added to db' + `(${intervention.title}).`,
        logLevel: 'info',
        statusCode: '',
      })
      return Promise.resolve(true)
    } catch (error) {
      addNewLog({
        logType: 'INTERVENTION',
        message: 'Error occurred while creating intervention' + `(${intervention.title}).`,
        logLevel: 'error',
        statusCode: '',
        logStack: JSON.stringify(error)
      })
      return false
    }
  }

  const interventionExistsByHid = (hid: string): boolean => {
    if (!hid) {
      return false
    }
    const existing = realm
      .objects<InterventionData>(RealmSchema.Intervention)
      .filtered('hid == $0', hid)
    return existing.length > 0
  }

  // `clientId` is the server record's `idempotencyKey`. It is this phone's own id
  // for a record made here, which the phone may not know as sent yet.
  const addNewIntervention = async (
    intervention: InterventionData,
    clientId?: string,
  ): Promise<boolean> => {
    try {
      // Skip if an intervention with the same HID is already stored, to avoid
      // creating a duplicate copy of the same server intervention.
      if (interventionExistsByHid(intervention.hid)
        || findOwnRecord(realm, intervention.intervention_id, clientId)) {
        return true
      }
      realm.write(() => {
        realm.create(
          RealmSchema.Intervention,
          intervention,
          Realm.UpdateMode.All,
        )
      })
      return Promise.resolve(true)
    } catch (error) {
      addNewLog({
        logType: 'INTERVENTION',
        message: 'Error occurred while adding server intervention ' + intervention.intervention_id,
        logLevel: 'error',
        statusCode: '',
        logStack: JSON.stringify(error)
      })
      return false
    }
  }

  // Upserts a server intervention into Realm during a manual refresh.
  // - Not stored locally yet -> add it.
  // - Stored, by either id (see storedRecord.ts), with nothing left to send ->
  //   bring it up to date, so edits made on the web show up on device.
  // - Stored with work that has not reached the server yet -> skip it to avoid
  //   clobbering that work.
  //
  // Refresh used to store a record made on this phone a second time. With
  // `dropCopy` such a copy is removed, once nothing on it is waiting to be sent.
  // Only pass it while no page of a record can be open: the page would lose the
  // record it shows.
  const refreshSyncedIntervention = async (
    intervention: InterventionData,
    options: { clientId?: string; dropCopy?: boolean } = {},
  ): Promise<'added' | 'updated' | 'skipped'> => {
    try {
      const own = findOwnRecord(realm, intervention.intervention_id, options.clientId)
      const copy = realm.objectForPrimaryKey<InterventionData>(
        RealmSchema.Intervention,
        intervention.intervention_id,
      )
      const known = [own, copy].filter((record): record is InterventionData => !!record)
      let result: 'added' | 'updated' | 'skipped' = 'skipped'
      realm.write(() => {
        for (const record of known) {
          const status = statusFromTrees(record)
          if (record.status !== status) record.status = status
        }
        // The copy counts as well: the two can list the same tree.
        if (known.some(record => record.status !== 'SYNCED')) return
        const [stored, second] = JSON.parse(JSON.stringify(known)) as InterventionData[]
        realm.create(
          RealmSchema.Intervention,
          stored
            ? mergeServerRecord(stored, intervention, second?.sample_trees)
            : intervention,
          Realm.UpdateMode.All,
        )
        result = stored ? 'updated' : 'added'
        if (own && copy && options.dropCopy && copy.status === 'SYNCED') {
          takeOverVisits(own, copy)
          realm.delete(copy)
        }
      })
      return result
    } catch (error) {
      addNewLog({
        logType: 'INTERVENTION',
        message: 'Error occurred while refreshing server intervention ' + intervention.intervention_id,
        logLevel: 'error',
        statusCode: '',
        logStack: JSON.stringify(error),
      })
      return 'skipped'
    }
  }

  // True only for a downloaded record. One made here is stored under its own id
  // and answers false on purpose: the scan for new records stops at the first
  // one it knows, and what a colleague saved just before this phone's upload
  // sits right below it.
  const interventionExists = (intervention_id: string): boolean => {
    if (!intervention_id) {
      return false
    }
    const existing = realm.objectForPrimaryKey<InterventionData>(
      RealmSchema.Intervention,
      intervention_id,
    )
    return existing !== null
  }

  const addMigrationInventory = async (
    intervention: InterventionData,
    inventory_id: string
  ): Promise<boolean> => {
    try {
      realm.write(() => {
        realm.create(
          RealmSchema.Intervention,
          intervention,
          Realm.UpdateMode.All,
        )
        const inventoryData = realm.objectForPrimaryKey<Inventory>(RealmSchema.Inventory, inventory_id);
        inventoryData.status = "MIGRATED"
      })

      return Promise.resolve(true)
    } catch (error) {
      addNewLog({
        logType: 'INTERVENTION',
        message: 'Error occurred while adding server intervention ' + intervention.intervention_id,
        logLevel: 'error',
        statusCode: '',
        logStack: JSON.stringify(error)
      })
      return false
    }
  }


  const addSampleTrees = async (id: string, treeDetails: SampleTree): Promise<boolean> => {
    try {
      realm.write(() => {
        const intervention = realm.objectForPrimaryKey<InterventionData>(RealmSchema.Intervention, id);
        const updatedTreeDetails = intervention.sample_trees.filter(el => el.tree_id !== treeDetails.tree_id);
        intervention.sample_trees = [...updatedTreeDetails, treeDetails]
        intervention.last_screen = "TREE_DETAILS"
      });
      addNewLog({
        logType: 'INTERVENTION',
        message: 'Sample Tree added to intervention' + `(${treeDetails.intervention_id}).`,
        logLevel: 'info',
        statusCode: '',
      })
      return true
    } catch (error) {
      addNewLog({
        logType: 'INTERVENTION',
        message: 'Error occurred while adding sample tree' + `(${treeDetails.intervention_id}).`,
        logLevel: 'error',
        statusCode: '',
        logStack: JSON.stringify(error)
      })
      return false
    }
  };



  const deleteSampleTreeIntervention = async (treeId: string, interventionID: string): Promise<boolean> => {
    try {
      realm.write(() => {
        const intervention = realm.objectForPrimaryKey<InterventionData>(RealmSchema.Intervention, interventionID);
        const sampleTree = realm.objectForPrimaryKey<SampleTree>(RealmSchema.TreeDetail, treeId);
        const filterTress = intervention.sample_trees.filter(el => el.tree_id !== treeId)
        intervention.sample_trees = filterTress
        realm.delete(sampleTree)
      });
      return true
    } catch (error) {
      return false;
    }
  };

  const updateSampleTreeImage = async (interventionID: string, treeId: string, imageUrl: string): Promise<boolean> => {
    try {
      realm.write(() => {
        const intervention = realm.objectForPrimaryKey<SampleTree>(RealmSchema.TreeDetail, treeId);
        intervention.image_url = imageUrl
      });
      return true
    } catch (error) {
      return false;
    }
  };

  const updateSampleTreeDetails = async (details: SampleTree): Promise<boolean> => {
    try {
      realm.write(() => {
        const treeDetails = realm.objectForPrimaryKey<SampleTree>(RealmSchema.TreeDetail, details.tree_id);
        treeDetails.specie_height = details.specie_height
        treeDetails.specie_diameter = details.specie_diameter
        treeDetails.tag_id = details.tag_id
        treeDetails.plantation_date = details.plantation_date
        const intervention = realm.objectForPrimaryKey<InterventionData>(RealmSchema.Intervention, details.intervention_id);
        intervention.last_updated_at = Date.now()
      });

      return true
    } catch (error) {
      return false;
    }
  };

  // `accuracy`: the phone's estimate for this coordinate in metres; null when
  // the phone did not measure it (tapped, or from a Garmin), which clears what
  // the tree held so a radius that belonged to another position is not kept;
  // undefined when the coordinate is the one the tree already had.
  const updatePlannedTreeLocation = async (interventionID: string, treeId: string, longitude: number, latitude: number, accuracy?: number | null): Promise<boolean> => {
    try {
      realm.write(() => {
        const treeDetails = realm.objectForPrimaryKey<SampleTree>(RealmSchema.TreeDetail, treeId);
        treeDetails.latitude = latitude
        treeDetails.longitude = longitude
        if (accuracy !== undefined) {
          treeDetails.location_accuracy = accuracy !== null ? String(accuracy) : ''
        }
        treeDetails.image_data = {
          ...treeDetails.image_data,
          latitude,
          longitude,
        }
        const intervention = realm.objectForPrimaryKey<InterventionData>(RealmSchema.Intervention, interventionID);
        intervention.location_type = 'Point'
        intervention.location = {
          type: 'Point',
          coordinates: JSON.stringify([[longitude, latitude]]),
        }
        intervention.coords = {
          type: 'Point',
          coordinates: [longitude, latitude],
        }
        intervention.last_updated_at = Date.now()
      });
      addNewLog({
        logType: 'INTERVENTION',
        message: `Planned tree location updated for intervention(${interventionID}).`,
        logLevel: 'info',
        statusCode: '',
      })
      return true
    } catch (error) {
      addNewLog({
        logType: 'INTERVENTION',
        message: `Error while updating planned tree location for intervention(${interventionID}).`,
        logLevel: 'error',
        statusCode: '',
        logStack: JSON.stringify(error)
      })
      return false;
    }
  };

  const updateInterventionsWithEmptyProjectIdWithCount = async (): Promise<{ success: boolean, count: number }> => {
    try {
      let updatedCount = 0;

      realm.write(() => {
        const interventionsWithEmptyProject = realm.objects<InterventionData>(RealmSchema.Intervention)
          .filtered('(project_id == "" OR project_id == null) AND is_complete == true AND status == "PENDING_DATA_UPLOAD"');

        updatedCount = interventionsWithEmptyProject.length;

        // Update each intervention
        for (const intervention of interventionsWithEmptyProject) {
          intervention.is_complete = false;
          intervention.status = 'INITIALIZED';
          intervention.last_updated_at = Date.now();
        }
      });

      addNewLog({
        logType: 'INTERVENTION',
        message: `Updated ${updatedCount} interventions with empty project_id`,
        logLevel: 'info',
        statusCode: '',
      });

      return { success: true, count: updatedCount };
    } catch (error) {
      addNewLog({
        logType: 'INTERVENTION',
        message: 'Error occurred while updating interventions with empty project_id',
        logLevel: 'error',
        statusCode: '',
        logStack: JSON.stringify(error)
      });
      return { success: false, count: 0 };
    }
  };

  const saveIntervention = async (interventionID: string): Promise<boolean> => {
    try {
      realm.write(() => {
        const intervention = realm.objectForPrimaryKey<InterventionData>(RealmSchema.Intervention, interventionID);
        if (!intervention) throw new Error(`Intervention not found: ${interventionID}`)
        intervention.is_complete = true
        intervention.status = 'PENDING_DATA_UPLOAD'
        // A quarantined record is out of the sync queue until someone changes it.
        // Saving is that change, so the flag clears here and the record is tried
        // again. Without this it stayed quarantined however often it was edited.
        intervention.fix_required = 'NO'
        intervention.fix_reason = ''
        intervention.last_updated_at = Date.now()
      });
      addNewLog({
        logType: 'INTERVENTION',
        message: `Intervention(${interventionID}) marked complete.`,
        logLevel: 'info',
        statusCode: ''
      })
      return true
    } catch (error) {
      addNewLog({
        logType: 'INTERVENTION',
        message: `Error occurred while marking Intervention(${interventionID}) complete.`,
        logLevel: 'info',
        statusCode: '',
        logStack: JSON.stringify(error)
      })
      return false;
    }
  };

  const updateInterventionDate = async (interventionID: string, date: number, isStart: boolean): Promise<boolean> => {
    try {
      realm.write(() => {
        const intervention = realm.objectForPrimaryKey<InterventionData>(RealmSchema.Intervention, interventionID);
        if (isStart) {
          intervention.intervention_date = date
        } else {
          intervention.intervention_end_date = date
        }
      });
      return true
    } catch (error) {
      addNewLog({
        logType: 'INTERVENTION',
        message: `Error occurred while updating Intervention(${interventionID}) date.`,
        logLevel: 'info',
        statusCode: '',
        logStack: JSON.stringify(error)
      })
      return false;
    }
  };


  // Only for a record the server does not have. False when nothing was deleted.
  const deleteIntervention = async (interventionID: string): Promise<boolean> => {
    try {
      // Asked again here: a sync can upload it while the question is on screen.
      const current = realm.objectForPrimaryKey<InterventionData>(RealmSchema.Intervention, interventionID);
      if (current && isOnServer(current)) return false
      realm.write(() => {
        const intervention = realm.objectForPrimaryKey<InterventionData>(RealmSchema.Intervention, interventionID);
        if (intervention) {
          realm.delete(intervention);
        }
        // Its half-marked boundary has nothing left to belong to, and would
        // otherwise sit in the drafts table for the life of the install.
        deleteDraftsInWrite(realm, interventionID);
      });
      return true
    } catch (error) {
      return false;
    }
  };

  const updateSampleTreeSpecies = async (interventionID: string, treeId: string, speciesDetails: IScientificSpecies): Promise<boolean> => {
    try {
      realm.write(() => {
        const treeDetails = realm.objectForPrimaryKey<SampleTree>(RealmSchema.TreeDetail, treeId);
        treeDetails.specie_name = speciesDetails.scientificName
        treeDetails.species_guid = speciesDetails.guid
        treeDetails.local_name = speciesDetails.aliases
        const intervention = realm.objectForPrimaryKey<InterventionData>(RealmSchema.Intervention, interventionID);
        if (!!intervention && !intervention.has_sample_trees) {
          intervention.planted_species = [{
            guid: speciesDetails.guid,
            scientificName: speciesDetails.scientificName,
            aliases: speciesDetails.aliases,
            count: 1,
            image: speciesDetails.image
          }]
        }
        intervention.last_updated_at = Date.now()
      });
      return true
    } catch (error) {
      return false;
    }
  };

  const updatePlantedSpeciesIntervention = async (interventionID: string, plantedSpecies: PlantedSpecies[]): Promise<boolean> => {
    try {
      realm.write(() => {
        const intervention = realm.objectForPrimaryKey<InterventionData>(RealmSchema.Intervention, interventionID);
        intervention.planted_species = plantedSpecies;
        intervention.last_updated_at = Date.now()
      });
      return true
    } catch (error) {
      return false;
    }
  };

  const deleteAllSyncedIntervention = async (): Promise<boolean> => {
    try {
      realm.write(() => {
        const unSyncedObjects = realm.objects(RealmSchema.Intervention).filtered('status == "SYNCED"');
        realm.delete(unSyncedObjects);
      });
      return true
    } catch (error) {
      addNewLog({
        logType: 'INTERVENTION',
        message: 'Error occurred while clearing synced interventions for logout action.',
        logLevel: 'error',
        statusCode: '',
        logStack: JSON.stringify(error)
      })
      return false;
    }
  };

  const updateInterventionLocation = async (interventionID: string, location: { type: string, coordinates: string }, isEntireSite: boolean, onlyUpdateLocation?: boolean): Promise<boolean> => {
    try {
      realm.write(() => {
        const intervention = realm.objectForPrimaryKey<InterventionData>(RealmSchema.Intervention, interventionID);
        intervention.location_type = location.type
        intervention.location = location
        intervention.entire_site = isEntireSite
        if (!onlyUpdateLocation) {
          intervention.last_screen = "LOCATION"
        }
        intervention.last_updated_at = Date.now()
      });
      addNewLog({
        logType: 'INTERVENTION',
        message: `Location updated for Intervention-${interventionID}(${isEntireSite ? 'Entire Site' : location.type})`,
        logLevel: 'info',
        statusCode: ''
      })
      return true
    } catch (error) {
      addNewLog({
        logType: 'INTERVENTION',
        message: 'Error occurred while updating intervention location',
        logLevel: 'error',
        statusCode: '',
        logStack: JSON.stringify(error)
      })
      return false;
    }
  };

  const updateInterventionPlantedSpecies = async (interventionID: string, species: PlantedSpecies, isEdit: boolean): Promise<boolean> => {
    try {
      realm.write(() => {
        const intervention = realm.objectForPrimaryKey<InterventionData>(RealmSchema.Intervention, interventionID);
        const filteredSpecies = intervention.planted_species.filter(el => el.guid !== species.guid)
        if (intervention.intervention_key === 'single-tree-registration') {
          intervention.planted_species = [species]
        } else {
          intervention.planted_species = [...JSON.parse(JSON.stringify(filteredSpecies)), species]
        }
        if (!isEdit) {
          intervention.last_screen = "SPECIES"
        }
      });
      addNewLog({
        logType: 'INTERVENTION',
        message: 'Species added to intervention' + `(${interventionID}).`,
        logLevel: 'info',
        statusCode: ''
      })
      return true
    } catch (error) {
      addNewLog({
        logType: 'INTERVENTION',
        message: 'Error occurred while adding intervention',
        logLevel: 'error',
        statusCode: '',
        logStack: JSON.stringify(error)
      })
      return false;
    }
  };

  const removeInterventionPlantedSpecies = async (interventionID: string, species: PlantedSpecies, isEdit?: boolean): Promise<boolean> => {
    try {
      realm.write(() => {
        const intervention = realm.objectForPrimaryKey<InterventionData>(RealmSchema.Intervention, interventionID);
        const filteredSpecies = intervention.planted_species.filter(el => el.guid !== species.guid)
        if (filteredSpecies.length === 0 && isEdit) {
          toast.show("At least 1 species is require")
          throw (new Error(''))
        }
        intervention.planted_species = [...JSON.parse(JSON.stringify(filteredSpecies))]
        if (!isEdit) {
          intervention.last_screen = "SPECIES"
        }
      });
      addNewLog({
        logType: 'INTERVENTION',
        message: 'Species removed from intervention' + `(${interventionID}).`,
        logLevel: 'info',
        statusCode: ''
      })
      return true
    } catch (error) {
      addNewLog({
        logType: 'INTERVENTION',
        message: 'Error occurred while removing intervention',
        logLevel: 'error',
        statusCode: '',
        logStack: JSON.stringify(error)
      })
      return false;
    }
  };

  const updateLocalFormDetailsIntervention = async (interventionID: string, addData: FormElement[]): Promise<boolean> => {
    try {
      realm.write(() => {
        const intervention = realm.objectForPrimaryKey<InterventionData>(RealmSchema.Intervention, interventionID);
        intervention.form_data = addData
        intervention.last_screen = "LOCAL_FORM"
      });
      addNewLog({
        logType: 'INTERVENTION',
        message: 'Additional form data added to intervention' + `(${interventionID}).`,
        logLevel: 'info',
        statusCode: ''
      })
      return true
    } catch (error) {
      addNewLog({
        logType: 'INTERVENTION',
        message: 'Error occurred while adding additional data',
        logLevel: 'error',
        statusCode: '',
        logStack: JSON.stringify(error)
      })
      return false;
    }
  };

  const updateDynamicFormDetails = async (interventionID: string, addData: FormElement[]): Promise<boolean> => {
    try {
      realm.write(() => {
        const intervention = realm.objectForPrimaryKey<InterventionData>(RealmSchema.Intervention, interventionID);
        intervention.additional_data = addData
        intervention.last_screen = "DYNAMIC_FORM"
      });
      addNewLog({
        logType: 'INTERVENTION',
        message: 'Form data added to intervention' + `(${interventionID}).`,
        logLevel: 'info',
        statusCode: ''
      })
      return true
    } catch (error) {
      addNewLog({
        logType: 'INTERVENTION',
        message: 'Error while adding form data',
        logLevel: 'error',
        statusCode: '',
        logStack: JSON.stringify(error)
      })
      return false;
    }
  };

  const updateInterventionLastScreen = async (interventionID: string, screenName: LAST_SCREEN): Promise<boolean> => {
    try {
      realm.write(() => {
        const intervention = realm.objectForPrimaryKey<InterventionData>(RealmSchema.Intervention, interventionID);
        intervention.last_screen = screenName
      });
      addNewLog({
        logType: 'INTERVENTION',
        message: 'Updated last screen for intervention' + `(${interventionID}).`,
        logLevel: 'info',
        statusCode: '',
      })
      return true
    } catch (error) {
      addNewLog({
        logType: 'INTERVENTION',
        message: 'Error while updating last screen for intervention' + `(${interventionID}).`,
        logLevel: 'error',
        statusCode: '',
        logStack: JSON.stringify(error)
      })
      return false;
    }
  };


  const updateInterventionProjectAndSite = async (interventionID: string, projectData: DropdownData, siteData: DropdownData): Promise<boolean> => {
    try {
      realm.write(() => {
        const intervention = realm.objectForPrimaryKey<InterventionData>(RealmSchema.Intervention, interventionID);
        intervention.project_id = projectData.value
        intervention.project_name = projectData.label
        intervention.site_id = siteData.value
        intervention.site_name = siteData.label
        intervention.last_updated_at = Date.now()
        intervention.fix_required = 'NO'
      });
      addNewLog({
        logType: 'INTERVENTION',
        message: 'Updated last screen for intervention' + `(${interventionID}).`,
        logLevel: 'info',
        statusCode: '',
      })
      return true
    } catch (error) {
      addNewLog({
        logType: 'INTERVENTION',
        message: 'Error while updating last screen for intervention' + `(${interventionID}).`,
        logLevel: 'error',
        statusCode: '',
        logStack: JSON.stringify(error)
      })
      return false;
    }
  };

  const updateInterventionMetaData = async (interventionID: string, metaData: any,): Promise<boolean> => {
    try {
      realm.write(() => {
        const intervention = realm.objectForPrimaryKey<InterventionData>(RealmSchema.Intervention, interventionID);
        intervention.meta_data = metaData
      });
      addNewLog({
        logType: 'INTERVENTION',
        message: 'Updated metadata for intervention' + `(${interventionID}).`,
        logLevel: 'info',
        statusCode: '',
      })
      return true
    } catch (error) {
      addNewLog({
        logType: 'INTERVENTION',
        message: 'Error while updating metadata for intervention' + `(${interventionID}).`,
        logLevel: 'error',
        statusCode: '',
        logStack: JSON.stringify(error)
      })
      return false;
    }
  };

  const updateEditAdditionalData = async (interventionID: string, form_data: FormElement[], additional_data: FormElement[]): Promise<boolean> => {
    try {
      realm.write(() => {
        const intervention = realm.objectForPrimaryKey<InterventionData>(RealmSchema.Intervention, interventionID);
        intervention.form_data = form_data
        intervention.additional_data = additional_data
        intervention.last_updated_at = Date.now()
      });
      addNewLog({
        logType: 'INTERVENTION',
        message: 'Updated additional data for intervention' + `(${interventionID}).`,
        logLevel: 'info',
        statusCode: '',
      })
      return true
    } catch (error) {
      addNewLog({
        logType: 'INTERVENTION',
        message: 'Error while updating additional for intervention' + `(${interventionID}).`,
        logLevel: 'error',
        statusCode: '',
        logStack: JSON.stringify(error)
      })
      return false;
    }
  };

  // Appends one field the user typed on the review screen to this one
  // intervention. Stored as a FormElement so it renders and syncs exactly like
  // the answers the built-in form produces: `handleAdditionalData` in syncHelper
  // keys the upload payload by `key`, so a label that slugs to an existing key
  // gets a numeric suffix rather than overwriting the earlier field.
  const addInterventionAdditionalField = async (
    interventionID: string,
    field: { label: string; value: string; unit: string; visibility: 'public' | 'private' }
  ): Promise<boolean> => {
    try {
      realm.write(() => {
        const intervention = realm.objectForPrimaryKey<InterventionData>(RealmSchema.Intervention, interventionID);
        const taken = new Set([...intervention.additional_data, ...intervention.form_data].map(el => el.key))
        const baseKey = slugifyLabel(field.label)
        let key = baseKey
        let suffix = 2
        while (taken.has(key)) {
          key = `${baseKey}-${suffix}`
          suffix += 1
        }
        // Only the properties without a schema default are set; the rest come
        // from the FormElement schema, which is also why `condition` and
        // `sub_form` are left out (they are strings in Realm, objects in TS).
        const element: FormElement = {
          element_id: uuid(),
          index: intervention.additional_data.length,
          key,
          label: field.label,
          type: 'INPUT',
          unit: field.unit,
          visibility: field.visibility,
          data_type: 'string',
          value: field.value,
          keyboard_type: 'default',
        }
        intervention.additional_data.push(element)
        intervention.last_updated_at = Date.now()
      });
      addNewLog({
        logType: 'INTERVENTION',
        message: 'Added a field to intervention' + `(${interventionID}).`,
        logLevel: 'info',
        statusCode: '',
      })
      return true
    } catch (error) {
      addNewLog({
        logType: 'INTERVENTION',
        message: 'Error while adding a field to intervention' + `(${interventionID}).`,
        logLevel: 'error',
        statusCode: '',
        logStack: JSON.stringify(error)
      })
      return false;
    }
  };

  // Adds one key/value pair straight into this intervention's meta_data, in the
  // same entry shape Forms and the device metadata use, so the review screen and
  // the upload payload both read it without a special case. A repeated label
  // replaces the earlier entry in its bucket, which is what a key/value list
  // means.
  const addInterventionMetadataEntry = async (
    interventionID: string,
    entry: { label: string; value: string; visibility: 'public' | 'private' }
  ): Promise<boolean> => {
    try {
      realm.write(() => {
        const intervention = realm.objectForPrimaryKey<InterventionData>(RealmSchema.Intervention, interventionID);
        const parsed = intervention.meta_data ? JSON.parse(intervention.meta_data) : {}
        const bucket = { ...(parsed[entry.visibility] || {}) }
        bucket[slugifyLabel(entry.label)] = buildMetaEntry(entry.label, entry.value, entry.visibility)
        intervention.meta_data = JSON.stringify({ ...parsed, [entry.visibility]: bucket })
        intervention.last_updated_at = Date.now()
      });
      addNewLog({
        logType: 'INTERVENTION',
        message: 'Added a metadata entry to intervention' + `(${interventionID}).`,
        logLevel: 'info',
        statusCode: '',
      })
      return true
    } catch (error) {
      addNewLog({
        logType: 'INTERVENTION',
        message: 'Error while adding a metadata entry to intervention' + `(${interventionID}).`,
        logLevel: 'error',
        statusCode: '',
        logStack: JSON.stringify(error)
      })
      return false;
    }
  };

  const updateInterventionStatus = async (interventionID: string, hid: string, location_id: string, status: INTERVENTION_STATUS): Promise<boolean> => {
    try {
      realm.write(() => {
        const intervention = realm.objectForPrimaryKey<InterventionData>(RealmSchema.Intervention, interventionID);
        intervention.status = status
        intervention.hid = hid
        intervention.location_id = location_id
      });
      addNewLog({
        logType: 'DATA_SYNC',
        message: 'Intervention status updated ' + interventionID,
        logLevel: 'info',
        statusCode: '',
      })
      return true
    } catch (error) {
      addNewLog({
        logType: 'DATA_SYNC',
        message: 'DB write error Intervention ' + interventionID,
        logLevel: 'error',
        statusCode: '',
        logStack: JSON.stringify(error)
      })
      return false;
    }
  };

  const markPlannedInterventionSynced = async (interventionID: string, treeId: string, treeHid: string, treeUid: string, cdnImage?: string): Promise<boolean> => {
    let foundIntervention = false;
    let foundTree = false;
    // Critical write: flip statuses to SYNCED. Kept minimal so nothing here can
    // throw and roll back the status change (that was the bug: a failure on the
    // image_data line below rolled back the whole transaction, leaving the
    // intervention stuck at PENDING_DATA_UPLOAD even though the server saved it).
    try {
      realm.write(() => {
        const intervention = realm.objectForPrimaryKey<InterventionData>(RealmSchema.Intervention, interventionID);
        if (intervention) {
          foundIntervention = true;
          intervention.status = 'SYNCED'
          intervention.last_updated_at = Date.now()
          intervention.is_planned = false
        }
        const treeDetails = realm.objectForPrimaryKey<SampleTree>(RealmSchema.TreeDetail, treeId);
        if (treeDetails) {
          foundTree = true;
          treeDetails.status = 'SYNCED'
          if (treeHid) treeDetails.hid = treeHid
          if (treeUid) treeDetails.sloc_id = treeUid
        }
      });
    } catch (error) {
      addNewLog({
        logType: 'DATA_SYNC',
        message: 'DB status write error Planned intervention ' + interventionID,
        logLevel: 'error',
        statusCode: '',
        logStack: JSON.stringify(error)
      })
      return false;
    }

    // Best-effort write: image metadata is cosmetic. A failure here must not undo
    // the SYNCED status above, so it runs in its own transaction + try/catch.
    try {
      realm.write(() => {
        const treeDetails = realm.objectForPrimaryKey<SampleTree>(RealmSchema.TreeDetail, treeId);
        if (treeDetails) {
          if (cdnImage) treeDetails.cdn_image_url = cdnImage
          treeDetails.image_data = {
            ...treeDetails.image_data,
            isImageUploaded: !!cdnImage,
          }
        }
      });
    } catch (imageError) {
      addNewLog({
        logType: 'DATA_SYNC',
        message: 'Planned intervention image metadata write failed (non-fatal) ' + interventionID,
        logLevel: 'warn',
        statusCode: '',
        logStack: JSON.stringify(imageError)
      })
    }

    addNewLog({
      logType: 'DATA_SYNC',
      message: `Planned synced foundIntervention=${foundIntervention} foundTree=${foundTree} id=${interventionID} treeId=${treeId}`,
      logLevel: foundIntervention ? 'info' : 'error',
      statusCode: '',
    })
    return foundIntervention
  };

  const updateTreeStatus = async (tree_id: string, hid: string, sloc_id: string, status: INTERVENTION_STATUS, parent_id: string, coordinates: any): Promise<boolean> => {
    try {
      realm.write(() => {
        const treeDetails = realm.objectForPrimaryKey<SampleTree>(RealmSchema.TreeDetail, tree_id);
        treeDetails.parent_id = parent_id
        treeDetails.hid = hid
        treeDetails.sloc_id = sloc_id
        treeDetails.status = status
        treeDetails.image_data = {
          ...treeDetails.image_data,
          coordinateID: coordinates[0].id,
          isImageUploaded: false,
        }
      });
      addNewLog({
        logType: 'DATA_SYNC',
        message: 'Tree status updated ' + tree_id,
        logLevel: 'info',
        statusCode: '',
      })
      return true
    } catch (error) {
      addNewLog({
        logType: 'DATA_SYNC',
        message: 'DB write error TreeStatus ' + tree_id,
        logLevel: 'error',
        statusCode: '',
        logStack: JSON.stringify(error)
      })
      return false;
    }
  };


  // The reason travels with the flag. A record that only says "Fix required"
  // asks the user to guess, which is what the preview banner exists to stop.
  // A single tree is one upload, so the record and its tree take their server ids in
  // one write. In two, an app that was closed in between left a tree without an id,
  // and its photo and visits waited for one for ever.
  const updateSingleTreeStatus = async (
    interventionID: string,
    treeId: string,
    sent: { parentHid: string, parentId: string, treeHid: string, treeId: string, coordinates: any },
    status: INTERVENTION_STATUS,
  ): Promise<boolean> => {
    try {
      realm.write(() => {
        const intervention = realm.objectForPrimaryKey<InterventionData>(RealmSchema.Intervention, interventionID);
        const treeDetails = realm.objectForPrimaryKey<SampleTree>(RealmSchema.TreeDetail, treeId);
        if (!intervention || !treeDetails) throw new Error('Record or tree not found')
        intervention.status = status
        intervention.hid = sent.parentHid
        intervention.location_id = sent.parentId
        treeDetails.parent_id = sent.parentId
        treeDetails.hid = sent.treeHid
        treeDetails.sloc_id = sent.treeId
        treeDetails.status = status
        treeDetails.image_data = {
          ...treeDetails.image_data,
          coordinateID: sent.coordinates[0].id,
          isImageUploaded: false,
        }
      });
      addNewLog({
        logType: 'DATA_SYNC',
        message: 'Single tree status updated ' + interventionID,
        logLevel: 'info',
        statusCode: '',
      })
      return true
    } catch (error) {
      addNewLog({
        logType: 'DATA_SYNC',
        message: 'DB write error Single tree ' + interventionID,
        logLevel: 'error',
        statusCode: '',
        logStack: JSON.stringify(error)
      })
      return false;
    }
  };

  const updateFixRequireIntervention = async (interventionID: string, fix: FIX_REQUIRED, reason = ''): Promise<boolean> => {
    try {
      realm.write(() => {
        const Intervention = realm.objectForPrimaryKey<InterventionData>(RealmSchema.Intervention, interventionID);
        if (!Intervention) throw new Error(`Intervention not found: ${interventionID}`)
        Intervention.fix_required = fix
        Intervention.fix_reason = fix === 'NO' ? '' : reason
        Intervention.last_updated_at = Date.now()
      });
      return true
    } catch (error) {
      addNewLog({
        logType: 'DATA_SYNC',
        message: 'DB write error Intervention error ' + interventionID,
        logLevel: 'error',
        statusCode: '',
        logStack: JSON.stringify(error)
      })
      return false;
    }
  };

  const updateTreeStatusFixRequire = async (interventionID: string, tree_id: string, fix: FIX_REQUIRED): Promise<boolean> => {
    try {
      realm.write(() => {
        const treeDetails = realm.objectForPrimaryKey<SampleTree>(RealmSchema.TreeDetail, tree_id);
        treeDetails.fix_required = fix
        const Intervention = realm.objectForPrimaryKey<InterventionData>(RealmSchema.Intervention, interventionID);
        Intervention.last_updated_at = Date.now()
      });
      addNewLog({
        logType: 'DATA_SYNC',
        message: 'Tree status updated ' + tree_id,
        logLevel: 'info',
        statusCode: '',
      })
      return true
    } catch (error) {
      addNewLog({
        logType: 'DATA_SYNC',
        message: 'DB write error TreeStatus ' + tree_id,
        logLevel: 'error',
        statusCode: '',
        logStack: JSON.stringify(error)
      })
      return false;
    }
  };

  const checkImageSize = async (url: string) => {
    try {
      const imageFile = new File(url);
      const imageInfo = imageFile.info();
      if (imageInfo.size !== undefined) {
        dispatch(updateImageSize(imageInfo.size));
      }
    } catch (error) {
      addNewLog({
        logType: 'DATA_SYNC',
        message: 'DB write error Image size',
        logLevel: 'error',
        statusCode: '',
        logStack: JSON.stringify(error)
      })
    }
  }

  // `cdnImage` is null for a tree that is finished without a photo.
  const updateTreeImageStatus = async (tree_id: string, interventionId: string, cdnImage: string | null): Promise<boolean> => {
    try {
      let imagePath = ''
      realm.write(() => {
        const treeDetails = realm.objectForPrimaryKey<SampleTree>(RealmSchema.TreeDetail, tree_id);
        treeDetails.status = 'SYNCED'
        if (cdnImage !== null) {
          treeDetails.image_data = {
            ...treeDetails.image_data,
            isImageUploaded: true,
          }
          treeDetails.cdn_image_url = cdnImage
          imagePath = treeDetails.image_url
        }
        const intervention = realm.objectForPrimaryKey<InterventionData>(RealmSchema.Intervention, interventionId);
        const filterTrees = intervention.sample_trees.filter(el => el.tree_id !== tree_id)
        const hasPendingSampleTree = filterTrees.some(el => el.status !== 'SYNCED')
        if (!hasPendingSampleTree) {
          intervention.status = 'SYNCED'
        }
      });
      if (imagePath) checkImageSize(imagePath)
      addNewLog({
        logType: 'DATA_SYNC',
        message: 'Tree Image status updated ' + tree_id,
        logLevel: 'info',
        statusCode: '',
      })
      return true
    } catch (error) {
      addNewLog({
        logType: 'DATA_SYNC',
        message: 'DB write error Image Status ' + tree_id,
        logLevel: 'error',
        statusCode: '',
        logStack: JSON.stringify(error)
      })
      return false;
    }
  };

  const addPlantHistory = async (treeId: string, e: History, skip?: boolean): Promise<boolean> => {
    try {
      realm.write(() => {
        const treeDetails = realm.objectForPrimaryKey<SampleTree>(RealmSchema.TreeDetail, treeId);
        const now = new Date();
        if (skip) {
          treeDetails.status = 'SKIP_REMEASUREMENT'
        } else {
          treeDetails.remeasurement_dates = {
            ...treeDetails.remeasurement_dates,
            lastMeasurement: Date.now(),
            nextMeasurement: new Date(now.setFullYear(now.getFullYear() + 1)).getTime()// check when do i need to set this
          }
          treeDetails.specie_diameter = e.diameter
          treeDetails.specie_height = e.height
          if (e.imageUrl && !e.status) {
            treeDetails.image_url = e.imageUrl
            treeDetails.cdn_image_url = ''
          }
          if (e.status) {
            treeDetails.is_alive = false
          }
          treeDetails.remeasurement_requires = false
          treeDetails.history = [...treeDetails.history, e]
          treeDetails.status = treeDetails.is_alive ? 'REMEASUREMENT_DATA_UPLOAD' : 'REMEASUREMENT_EVENT_UPDATE'
        }
      });
      return true
    } catch (error) {
      return false;
    }
  };


  const EditHistory = async (hid: string, treeId: string, e: History): Promise<boolean> => {
    try {
      realm.write(() => {
        const treeDetails = realm.objectForPrimaryKey<SampleTree>(RealmSchema.TreeDetail, treeId);
        const now = new Date();
        treeDetails.remeasurement_dates = {
          ...treeDetails.remeasurement_dates,
          lastMeasurement: Date.now(),
          nextMeasurement: new Date(now.setFullYear(now.getFullYear() + 1)).getTime()// check when do i need to set this
        }
        treeDetails.specie_diameter = e.diameter
        treeDetails.specie_height = e.height
        if (e.imageUrl && !e.status) {
          treeDetails.image_url = e.imageUrl
          treeDetails.cdn_image_url = ''
        }
        if (e.status) {
          treeDetails.is_alive = false
        } else {
          treeDetails.is_alive = true
        }
        treeDetails.remeasurement_requires = false
        const filteredHistory = treeDetails.history.filter(el => el.history_id !== hid)
        treeDetails.history = [...filteredHistory, e]
        treeDetails.status = treeDetails.is_alive ? 'REMEASUREMENT_DATA_UPLOAD' : 'REMEASUREMENT_EVENT_UPDATE'
      });
      return true
    } catch (error) {
      return false;
    }
  };

  const checkAndUpdatePlantHistory = async (interventionID: string): Promise<boolean> => {
    try {
      realm.write(() => {
        const interventionData = realm.objectForPrimaryKey<InterventionData>(RealmSchema.Intervention, interventionID);
        if (!interventionData) throw new Error(`Intervention not found: ${interventionID}`)
        const newStatus = isAllRemeasurementDone(interventionData.sample_trees);
        interventionData.remeasurement_required = newStatus
        interventionData.status = 'PENDING_REMEASUREMENT_SYNC'
        // Like any other edit, a new or corrected visit puts a refused record in the
        // queue again. INCOMPLETE_DATA is about the server's data, so it stays.
        if (interventionData.fix_required !== 'INCOMPLETE_DATA') {
          interventionData.fix_required = 'NO'
          interventionData.fix_reason = ''
        }
        interventionData.last_updated_at = Date.now()
        if (!newStatus) {
          const now = new Date();
          interventionData.next_measurement_date = new Date(now.setFullYear(now.getFullYear() + 1)).getTime()
        }
      });
      return true
    } catch (error) {
      return false;
    }
  };

  const updateProjectIdMissing = async (interventionID: string): Promise<boolean> => {
    try {
      realm.write(() => {
        const interventionData = realm.objectForPrimaryKey<InterventionData>(RealmSchema.Intervention, interventionID);
        interventionData.is_complete = false
        interventionData.status = 'INITIALIZED'
        interventionData.last_screen = 'DYNAMIC_FORM'
        interventionData.fix_required = 'PROJECT_ID_MISSING'
        interventionData.last_updated_at = Date.now()
      });
      return true
    } catch (error) {
      return false;
    }
  };

  const updateRemeasurementStatus = async (interventionID: string, treeID: string, historyID: string, skip?: boolean): Promise<boolean> => {
    try {
      realm.write(() => {
        const interventionData = realm.objectForPrimaryKey<InterventionData>(RealmSchema.Intervention, interventionID);
        const treeData = realm.objectForPrimaryKey<SampleTree>(RealmSchema.TreeDetail, treeID);
        if (!skip) {
          const history = realm.objectForPrimaryKey<History>(RealmSchema.PlantLocationHistory, historyID);
          history.dataStatus = 'SYNCED'
        }
        // A visit that was edited while the old version was on its way is a new
        // one, and it still has to go out.
        const unsent = treeData?.history.find(el => UNSENT_VISIT.includes(el.dataStatus))
        treeData.status = unsent?.dataStatus ?? 'SYNCED'
        treeData.remeasurement_requires = false
        if (interventionData.sample_trees.every(el => el.status === 'SYNCED')) {
          interventionData.status = 'SYNCED'
        }
        interventionData.last_updated_at = Date.now()
      });
      return true
    } catch (error) {
      return false;
    }
  };

  const resetIntervention = async (interventionID: string): Promise<boolean> => {
    try {
      realm.write(() => {
        const interventionData = realm.objectForPrimaryKey<InterventionData>(RealmSchema.Intervention, interventionID);
        interventionData.is_complete = false
        interventionData.status = 'INITIALIZED'
        interventionData.last_screen = 'DYNAMIC_FORM'
        interventionData.last_updated_at = Date.now()
      });
      return true
    } catch (error) {
      return false;
    }
  };

  // Where the intervention's location came from (see src/gps/provenance.ts).
  // One write: the structured record into meta_data.app.location, and the
  // readable entries into the private bucket, after clearing `clearLabels` so
  // a location captured again does not keep entries from the attempt before.
  const setInterventionLocationProvenance = async (
    interventionID: string,
    provenance: LocationProvenance,
    entries: LocationMetaEntry[],
    clearLabels: string[],
  ): Promise<boolean> => {
    try {
      realm.write(() => {
        const intervention = realm.objectForPrimaryKey<InterventionData>(RealmSchema.Intervention, interventionID);
        if (!intervention) {
          throw new Error('Intervention not found')
        }
        const parsed = intervention.meta_data ? JSON.parse(intervention.meta_data) : {}
        const bucket = { ...(parsed.private || {}) }
        clearLabels.forEach(label => {
          delete bucket[slugifyLabel(label)]
        })
        entries.forEach(entry => {
          bucket[slugifyLabel(entry.label)] = buildMetaEntry(entry.label, entry.value, entry.visibility)
        })
        intervention.meta_data = JSON.stringify({
          ...parsed,
          app: { ...(parsed.app || {}), location: provenance },
          private: bucket,
        })
        intervention.last_updated_at = Date.now()
      });
      return true
    } catch (error) {
      addNewLog({
        logType: 'INTERVENTION',
        message: 'Error while saving the location source of intervention' + `(${interventionID}).`,
        logLevel: 'error',
        statusCode: '',
        logStack: JSON.stringify(error)
      })
      return false;
    }
  }

  return { setInterventionLocationProvenance, addMigrationInventory, resetIntervention, initializeIntervention, updateInterventionLocation, updateInterventionPlantedSpecies, updateSampleTreeSpecies, updateInterventionLastScreen, updateSampleTreeDetails, addSampleTrees, updateLocalFormDetailsIntervention, updateDynamicFormDetails, updateInterventionMetaData, saveIntervention, addNewIntervention, refreshSyncedIntervention, interventionExists, removeInterventionPlantedSpecies, addPlantHistory, deleteAllSyncedIntervention, deleteSampleTreeIntervention, updateEditAdditionalData, addInterventionAdditionalField, addInterventionMetadataEntry, updateSampleTreeImage, deleteIntervention, updateInterventionStatus, updateTreeStatus, updateSingleTreeStatus, updateTreeImageStatus, checkAndUpdatePlantHistory, updateInterventionDate, updatePlantedSpeciesIntervention, updateInterventionProjectAndSite, updateFixRequireIntervention, updateTreeStatusFixRequire, updateProjectIdMissing, EditHistory, updateRemeasurementStatus, updateInterventionsWithEmptyProjectIdWithCount, updatePlannedTreeLocation, markPlannedInterventionSynced }
}

export default useInterventionManagement
