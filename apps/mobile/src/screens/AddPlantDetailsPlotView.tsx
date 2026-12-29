import { ScrollView, StyleSheet, Text, View } from 'react-native'
import React, { useEffect, useState } from 'react'
import { SafeAreaView } from 'react-native-safe-area-context'
import Header from 'src/components/common/Header'
import { Colors } from 'src/utils/constants'
import CustomButton from 'src/components/common/CustomButton'
import OutlinedTextInput from 'src/components/common/OutlinedTextInput'
import PlaceHolderSwitch from 'src/components/common/PlaceHolderSwitch'
import InterventionDatePicker from 'src/components/formBuilder/InterventionDatePicker'
import { IScientificSpecies } from 'src/types/interface/app.interface'
import StaticOutlineInput from 'src/components/formBuilder/StaticOutlineInput'
import PlantPlotListModal from 'src/components/monitoringPlot/PlotSpeciesList'
import { MonitoringPlot, PlantTimeLine, PlantedPlotSpecies } from 'src/types/interface/slice.interface'
import useMonitoringPlotManagement from 'src/hooks/realm/useMonitoringPlotManagement'
import { useRoute, RouteProp, useNavigation } from '@react-navigation/native'
import { RootStackParamList } from 'src/types/type/navigation.type'
import { generateUniquePlotId } from 'src/utils/helpers/monitoringPlotHelper/monitoringRealmHelper'
import { StackNavigationProp } from '@react-navigation/stack'
import { useToast } from 'react-native-toast-notifications'
import { decimalText, validateNumber } from 'src/utils/helpers/formHelper/validationHelper'
import { AvoidSoftInput, AvoidSoftInputView } from 'react-native-avoid-softinput'
import { RealmSchema } from 'src/types/enum/db.enum'
import { useRealm } from '@realm/react'
import { scaleSize, scaleFont } from 'src/utils/constants/mixins'
import i18next from 'src/locales/index'
import CustomDatePicker from 'src/components/common/CustomDatePicker'
import AddPlantImage from 'src/components/monitoringPlot/AddPlantImage'

const AddPlantDetailsPlotView = () => {
    const route = useRoute<RouteProp<RootStackParamList, 'AddPlantDetailsPlot'>>()
    const plotID = route.params?.id ?? '';
    const plantId = route.params?.plantId ?? '';
    const isEdit = route.params?.isEdit ?? false;
    const [isPlanted, setIsPlanted] = useState(true)
    const [measurementDate, setMeasurementDate] = useState(Date.now())
    const [species, setSpecies] = useState<IScientificSpecies | null>(null)
    const [height, setHeight] = useState('')
    const [width, setWidth] = useState('')
    const [isTreeAlive, setIsTreeAlive] = useState(true)
    const [showDatePicker, setShowDatePicker] = useState(false)
    const [showOtherDatePicker, setShowOtherDatePicker] = useState(false)
    // A plant that has been synced (has a server tree id) is read-only.
    const [isLocked, setIsLocked] = useState(false)

    const [plantingDate, setPlantingDate] = useState(Date.now())
    const [tag, setTag] = useState('')
    const [plantImage, setPlantImage] = useState('')
    const [speciesModal, setSpeciesModal] = useState(false)
    const { addPlantDetailsPlot, updatePlotPlatDetails, deletePlantDetails } = useMonitoringPlotManagement()
    const toggleSpeciesModal = () => {
        setSpeciesModal(!speciesModal)
    }
    const navigation = useNavigation<StackNavigationProp<RootStackParamList>>()
    const toast = useToast()

    const getSpeciesNames = () => {
        if (!species) {
            return 'Select Species';
        }

        const aliases = species.aliases.length > 0 ? species.aliases : ''; // Convert array to comma-separated string
        const scientificName = species.scientificName;

        return `${aliases} ${scientificName}`.trim(); // Use trim() to remove any leading/trailing spaces
    };
    const realm = useRealm()

    useEffect(() => {
        // This should be run when screen gains focus - enable the module where it's needed
        AvoidSoftInput.setShouldMimicIOSBehavior(true);
        return () => {
            // This should be run when screen loses focus - disable the module where it's not needed, to make a cleanup
            AvoidSoftInput.setShouldMimicIOSBehavior(false);
        };
    }, [])

    useEffect(() => {
        if (isEdit) {
            getPlantDetails()
        }
    }, [isEdit])

    const updateDetails = async () => {
        if (isLocked) {
            toast.show("This plant is already synced and can't be changed.")
            return
        }
        if (!species) {
            toast.show("Please select a species")
            return
        }
        const params = {
            type: isPlanted ? 'PLANTED' : 'RECRUIT',
            tag: tag,
            species: {
                guid: species.guid,
                scientificName: species.scientificName,
                aliases: species.aliases,
            },
        }
        const result = await updatePlotPlatDetails(plotID, plantId, params)
        if (result) {
            toast.show("Details updated successfully")
            navigation.goBack()
        } else {
            toast.show("Error occurred")
        }
    }
    const deleteHandler = async () => {
        if (isLocked) {
            toast.show("This plant is already synced and can't be deleted.")
            return
        }
        const result = await deletePlantDetails(plotID, plantId)
        if (result) {
            toast.show("Plant deleted")
            navigation.pop(2);
        } else {
            toast.show("Error occurred")
        }
    }

    const getPlantDetails = () => {
        const plotData = realm.objectForPrimaryKey<MonitoringPlot>(RealmSchema.MonitoringPlot, plotID);
        const plantData = plotData.plot_plants.find(el => el.plot_plant_id === plantId)
        if (plantData) {
            const speciesData: IScientificSpecies = {
                guid: plantData.guid,
                scientificName: plantData.scientificName,
                isUserSpecies: false,
                aliases: plantData.aliases,
            }
            setSpecies(speciesData)
            setTag(plantData.tag)
            setIsPlanted(plantData.type === 'PLANTED')
            setIsLocked(!!plantData.server_tree_id)
        }
    }


    const submitHandler = async () => {
        if (isTreeAlive) {
            const validWidth = validateNumber(width, 'width', 'width')
            const validHeight = validateNumber(height, 'height', 'height')
            if (validHeight.hasError) {
                toast.show(validHeight.errorMessage)
                return
            }
            if (validWidth.hasError) {
                toast.show(validWidth.errorMessage)
                return
            }
            if (!species) {
                toast.show("Please select a species")
                return
            }
        }
        const checkIsPlanted = () => {
            return isPlanted ? 'PLANTED' : 'RECRUIT'
        }
        const plantTimeline: PlantTimeLine = {
            status: !isTreeAlive ? 'DECEASED' : checkIsPlanted(),
            // Not checked for a dead tree, where the size can be left out.
            length: Number(height) || 0,
            width: Number(width) || 0,
            date: measurementDate,
            length_unit: 'm',
            width_unit: 'cm',
            image: plantImage,
            timeline_id: generateUniquePlotId(),
            sync_status: 'NOT_SYNCED',
        }
        const plantDetails: PlantedPlotSpecies = {
            plot_plant_id: generateUniquePlotId(),
            tag: tag,
            guid: species.guid,
            scientificName: species.scientificName,
            aliases: species.aliases,
            count: 1,
            image: species.image,
            timeline: [plantTimeline],
            planting_date: plantingDate,
            is_alive: isTreeAlive,
            type: isPlanted ? 'PLANTED' : 'RECRUIT',
            details_updated_at: Date.now(),
            latitude: 0,
            longitude: 0,
            server_tree_id: '',
        }
        await addPlantDetailsPlot(plotID, plantDetails)
        navigation.replace('CreatePlotMap', { id: plotID, plantId: plantDetails.plot_plant_id, markLocation: true })
    }
    const toggleDatePicker = () => {
        setShowDatePicker(prev => !prev)
    }



    const handleDateSelection = (n: number) => {
        if (!n) {
            setShowDatePicker(false)
            return
        }
        setMeasurementDate(prevState => n)
        setShowDatePicker(false)
    }



    const handleOtherDateSelection = (n: number) => {
        if (!n) {
            setShowOtherDatePicker(false)
            return
        }
        setPlantingDate(prevState => n)
        setShowOtherDatePicker(false)
    }

    const toggleOtherDatePicker = () => {
        setShowOtherDatePicker(prev => !prev)
    }


    return (
        <SafeAreaView style={styles.container}>
            <Header label='Add Plant' />
            {showDatePicker && <CustomDatePicker cb={handleDateSelection}
                selectedData={measurementDate || Date.now()}
            />}
            {showOtherDatePicker && <CustomDatePicker cb={handleOtherDateSelection}
                selectedData={plantingDate || Date.now()}
            />}
            <ScrollView>
                <AvoidSoftInputView
                    avoidOffset={20}
                    showAnimationDuration={200}
                    style={styles.container}>
                    <PlantPlotListModal isVisible={speciesModal} toggleModal={toggleSpeciesModal} setSpecies={setSpecies} />
                    <View style={styles.wrapper}>
                        {!isEdit && (
                            <AddPlantImage
                                image={plantImage}
                                screenType="PLOT_IMAGE"
                                onImageCaptured={setPlantImage}
                            />
                        )}
                        <PlaceHolderSwitch
                            description={i18next.t('label.tree_planted')}
                            selectHandler={setIsPlanted}
                            value={isPlanted}
                            infoText={i18next.t('label.tree_planted_note')}
                            showInfoIcon={true}
                        />
                        {!isEdit && <InterventionDatePicker
                            placeHolder={i18next.t('label.measurement_date')}
                            value={measurementDate}
                            showPicker={toggleDatePicker}
                        />}
                        <StaticOutlineInput placeHolder={i18next.t('label.species')} value={getSpeciesNames()} italics={true} callBack={toggleSpeciesModal} />
                        {!isEdit && <>
                            <View style={styles.inputWrapper}>
                                <OutlinedTextInput
                                    placeholder={i18next.t('label.height')}
                                    changeHandler={text => setHeight(decimalText(text))}
                                    keyboardType={'decimal-pad'}
                                    trailingText={'m'} errMsg={''} />
                            </View>
                            <View style={styles.inputWrapper}>
                                <OutlinedTextInput
                                    placeholder={i18next.t('label.diameter')}
                                    changeHandler={text => setWidth(decimalText(text))}
                                    keyboardType={'decimal-pad'}
                                    trailingText={'cm'} errMsg={''} />
                            </View>
                            <PlaceHolderSwitch
                                description={i18next.t('label.tree_alive')}
                                selectHandler={setIsTreeAlive}
                                value={isTreeAlive}
                            />
                            {isPlanted && <InterventionDatePicker
                                placeHolder={i18next.t('label.planting_date')}
                                value={plantingDate}
                                showPicker={toggleOtherDatePicker}
                            />}
                        </>}

                        <View style={styles.inputWrapper}>
                            <OutlinedTextInput
                                placeholder={i18next.t('label.tag')}
                                changeHandler={setTag}
                                keyboardType={'default'}
                                defaultValue={tag}
                                trailingText={''} errMsg={''} />
                        </View>
                    </View>
                </AvoidSoftInputView>
            </ScrollView>
            {isEdit ?
                isLocked ?
                <Text style={styles.lockedHint}>This plant has been synced and can no longer be edited or deleted.</Text> :
                <View style={styles.btnMinorContainer}>
                    <CustomButton
                        label={'Delete'}
                        containerStyle={styles.btnWrapper}
                        pressHandler={deleteHandler}
                        wrapperStyle={styles.borderWrapper}
                        labelStyle={styles.highlightLabel}
                        hideFadeIn
                    />
                    <CustomButton
                        label={'Save'}
                        containerStyle={styles.btnWrapper}
                        pressHandler={updateDetails}
                        wrapperStyle={styles.noBorderWrapper}
                        hideFadeIn
                    />
                </View> :
                <CustomButton
                    label="Save and Continue"
                    containerStyle={styles.btnContainer}
                    pressHandler={submitHandler}
                    hideFadeIn
                />}
        </SafeAreaView>
    )
}

export default AddPlantDetailsPlotView

const styles = StyleSheet.create({
    container: {
        width: '100%',
        height: '100%',
        backgroundColor: Colors.WHITE
    },
    scrollWrapper: {
        backgroundColor: Colors.BACKDROP_COLOR,
    },
    wrapper: {
        flex: 1,
        backgroundColor: Colors.BACKDROP_COLOR,
        alignItems: 'center',
        paddingTop: 20,
        paddingBottom: 140
    },
    inputWrapper: {
        width: '95%'
    },
    btnContainer: {
        width: '100%',
        height: 70,
        position: 'absolute',
        bottom: 30,
    },
    dropDownWrapper: {
        width: '98%',
        justifyContent: "center",
        alignItems: 'center'
    },
    staticInputContainer: {
        width: '92%',
        height: 60,
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 8,
        marginVertical: 10,
        borderWidth: 1,
        borderColor: Colors.GRAY_LIGHT,
        backgroundColor: Colors.WHITE
    },
    btnMinorContainer: {
        width: '100%',
        height: scaleSize(70),
        flexDirection: 'row',
        alignItems: 'center',
        position: 'absolute',
        bottom: 30,
        justifyContent: 'center'
    },
    btnWrapper: {
        width: '48%',
    },
    imageContainer: {
        width: '100%',
        height: '100%',
    },
    borderWrapper: {
        flexDirection: 'row',
        justifyContent: 'center',
        alignItems: 'center',
        paddingHorizontal: 15,
        paddingVertical: 5,
        width: '90%',
        height: '80%',
        backgroundColor: Colors.WHITE,
        borderRadius: 12,
        borderWidth: 2,
        borderColor: 'tomato'
    },
    noBorderWrapper: {
        flexDirection: 'row',
        justifyContent: 'center',
        alignItems: 'center',
        paddingHorizontal: 15,
        paddingVertical: 5,
        width: '90%',
        height: '80%',
        backgroundColor: Colors.PRIMARY_DARK,
        borderRadius: 12,
    },
    opaqueWrapper: {
        flexDirection: 'row',
        justifyContent: 'center',
        alignItems: 'center',
        paddingHorizontal: 15,
        paddingVertical: 5,
        width: '90%',
        height: '70%',
        backgroundColor: Colors.PRIMARY_DARK,
        borderRadius: 10,
    },
    highlightLabel: {
        fontSize: scaleFont(16),
        fontWeight: '400',
        color: 'tomato'
    },
    normalLabel: {
        fontSize: scaleFont(14),
        fontWeight: '400',
        color: Colors.WHITE,
        textAlign: 'center',
    },
    lockedHint: {
        position: 'absolute',
        bottom: 40,
        alignSelf: 'center',
        textAlign: 'center',
        color: Colors.TEXT_COLOR,
        fontSize: scaleFont(14),
        paddingHorizontal: 24,
    },
})