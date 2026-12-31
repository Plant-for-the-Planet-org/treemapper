import { ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native'
import React, { useEffect, useState } from 'react'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Colors, Typography } from 'src/utils/constants'
import PlotPlantRemeasureHeader from 'src/components/monitoringPlot/PlotPlantRemeasureHeader'
import { History, SampleTree } from 'src/types/interface/slice.interface'
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native'
import { StackNavigationProp } from '@react-navigation/stack'
import { RootStackParamList } from 'src/types/type/navigation.type'
import { useRealm } from '@realm/react'
import { RealmSchema } from 'src/types/enum/db.enum'
import OutlinedTextInput from 'src/components/common/OutlinedTextInput'
import PlaceHolderSwitch from 'src/components/common/PlaceHolderSwitch'
import { BACKDROP_COLOR, WHITE } from 'src/utils/constants/colors'
import CustomButton from 'src/components/common/CustomButton'
import { TREE_RE_STATUS } from 'src/types/type/app.type'
import CustomDropDownPicker from 'src/components/common/CustomDropDown'
import PenIcon from 'assets/images/svg/PenIcon.svg'
import { DropdownData } from 'src/types/interface/app.interface'
import { v4 as uuid } from 'uuid'
import useInterventionManagement from 'src/hooks/realm/useInterventionManagement'
import { useToast } from 'react-native-toast-notifications'
import { useDispatch, useSelector } from 'react-redux'
import { RootState } from 'src/store'
import { SCALE_26, SCALE_36 } from 'src/utils/constants/spacing'
import { AvoidSoftInput, AvoidSoftInputView } from 'react-native-avoid-softinput'
import { DBHInMeter, meterToFoot, nonISUCountries } from 'src/utils/constants/appConstant'
import { convertMeasurements, getConvertedDiameter, getConvertedHeight } from 'src/utils/constants/measurements'
import i18next from 'i18next'
import { measurementValidation } from 'src/utils/constants/measurementValidation'
import AlertModal from 'src/components/common/AlertModal'
import DeleteModal from 'src/components/common/DeleteModal'
import getUserLocation from 'src/utils/helpers/getUserLocation'
import useLocationPermission from 'src/hooks/useLocationPermission'
import { judgeProximity, ProximityResult } from 'src/gps/proximity'
import { parseAccuracy } from 'src/gps/provenance'
import * as ExpoImage from 'expo-image'
import GuideTarget from 'src/components/guide/GuideTarget'
import { GUIDE_FACTS, GUIDE_TARGETS } from 'src/guide/guides'
import { guideEvent } from 'src/guide/guideStore'
import { isTagUsedOnDevice, isValidTag, readTagChange, tagChangeDetail } from 'src/utils/helpers/treeTagHelper'
import { registerRatingEvent } from 'src/store/slice/appStateSlice'

const PredefineReasons: Array<{
    label: string
    value: TREE_RE_STATUS
    index: number
}> = [
        {
            label: 'Drought',
            value: 'drought',
            index: 0,
        },
        {
            label: 'Fire',
            value: 'fire',
            index: 1,
        },
        {
            label: "Flood",
            value: 'flood',
            index: 2,
        },
        {
            label: "Disease",
            value: 'disease',
            index: 2,
        },
        {
            label: 'Other',
            value: 'other',
            index: 3,
        }
    ]



// How close counts as "at the tree" before allowing for GPS error.
const REMEASURE_RANGE_M = 20

const TreeRemeasurementView = () => {
    const [treeDetails, setTreeDetails] = useState<SampleTree | null>(null)
    const [height, setHeight] = useState('')
    const [width, setWidth] = useState('')
    const navigation = useNavigation<StackNavigationProp<RootStackParamList>>()
    const dispatch = useDispatch()
    const { addPlantHistory, checkAndUpdatePlantHistory, EditHistory } = useInterventionManagement()
    const route = useRoute<RouteProp<RootStackParamList, 'TreeRemeasurement'>>()
    const [isAlive, setIsAlive] = useState(true)
    const [comment, setComment] = useState('')
    const imageDetails = useSelector((state: RootState) => state.cameraState)
    const [imageId, setImageId] = useState('')
    const [loading, setLoading] = useState(false)
    const toast = useToast()
    const interventionId = route.params?.interventionId ?? "";
    const treeId = route.params?.treeId ?? '';
    const isEdit = route.params?.isEdit ?? false;
    const historyID = route.params?.historyId ?? '';
    const [type, setType] = useState<DropdownData>(PredefineReasons[0])
    const realm = useRealm()
    const [imageUri, setImageUri] = useState('')
    const [heightErrorMessage, setHeightErrorMessage] = useState('')
    const [showOptimalAlert, setShowOptimalAlert] = useState(false)
    const [widthErrorMessage, setWidthErrorMessage] = useState('')
    const [diameterLabel, setDiameterLabel] = useState<string>(
        i18next.t('label.measurement_basal_diameter'),
    );
    const Country = useSelector((state: RootState) => state.userState.country)
    const isNonISUCountry = nonISUCountries.includes(Country)
    const [tag, setTag] = useState('')
    const [tagErrorMessage, setTagErrorMessage] = useState('')
    const [showTagUsedAlert, setShowTagUsedAlert] = useState(false)
    const [showSkipModal, setShowSkipModal] = useState(false)
    const [showAccuracyModal, setShowAccuracyModal] = useState(false)
    // Why the location warning is up: too far, or GPS too weak to tell.
    const [proximity, setProximity] = useState<ProximityResult | null>(null)
    // The 20 m proximity gate below is only meaningful against a live fix, and
    // this screen has no map to keep one running.
    useLocationPermission({ track: true })
    useEffect(() => {
        if (treeId) {
            const treeData = realm.objectForPrimaryKey<SampleTree>(RealmSchema.TreeDetail, treeId);
            if (treeData) {
                setTreeDetails(treeData)
                setIsAlive(treeData.is_alive)
                setTag(treeData.tag_id)
                if (isEdit) {
                    setImageUri(treeData.image_url)
                }
            }
        }
    }, [treeId])

    useEffect(() => {
        if (imageId === imageDetails.id && imageId !== '') {
            setImageUri(imageDetails.url)
        }
    }, [imageDetails])

    useEffect(() => {
        AvoidSoftInput.setShouldMimicIOSBehavior(true);
        return () => {
            AvoidSoftInput.setShouldMimicIOSBehavior(false);
        };
    })

    // Whether the phone is at the tree, allowing for the accuracy of both the
    // phone's reading and the tree's recorded point (src/gps/proximity.ts). It
    // used to be a flat 20 m on two positions treated as exact, so a person at
    // the tree with an ordinary ±15 m reading was told they were not.
    const checkProximity = (): ProximityResult => {
        const { lat, long, accuracy, isStale } = getUserLocation()
        return judgeProximity({
            phone: { lat, lng: long, accuracy, isStale },
            target: {
                lat: treeDetails.latitude,
                lng: treeDetails.longitude,
                accuracy: parseAccuracy(treeDetails.location_accuracy),
            },
            rangeM: REMEASURE_RANGE_M,
        })
    }

    // Stored with the record, so "submitted away from the tree" can later be
    // told apart from "submitted on weak GPS".
    const proximityDetail = (result: ProximityResult) => ({
        key: 'proximity',
        value: JSON.stringify({
            verdict: result.verdict,
            distanceM: result.distanceM !== null ? Math.round(result.distanceM * 10) / 10 : null,
            allowedM: Math.round(result.allowedM * 10) / 10,
            accuracyM: result.phoneAccuracyM !== null ? Math.round(result.phoneAccuracyM * 10) / 10 : null,
        }),
        accessType: 'app' as const,
    })

    const handleSkip = async () => {
        setShowSkipModal(false)
        const updatedHeight = height.replace(/,/g, '.');
        const updatedWidth = width.replace(/,/g, '.');
        const { lat, long } = getUserLocation()
        // Weak or stale GPS cannot confirm proximity, so it must not read as "yes".
        const skipProximity = checkProximity()
        const isWithin20m = skipProximity.verdict === 'near'
        const param: History = {
            history_id: uuid(),
            eventName: 'skip',
            eventDate: Date.now(),
            imageUrl: imageUri,
            cdnImageUrl: '',
            diameter: isAlive ? getConvertedDiameter(
                updatedWidth,
                isNonISUCountry,
            ) : treeDetails.specie_diameter,
            height: isAlive ? getConvertedHeight(
                updatedHeight,
                isNonISUCountry,
            ) : treeDetails.specie_height,
            appMetadata: '',
            status: isAlive ? '' : 'dead',
            statusReason: type.value,
            dataStatus: 'SKIP_REMEASUREMENT',
            parentId: treeId,
            samplePlantLocationIndex: 0,
            lastScreen: '',
            additionalDetails: [
                {
                    key: 'comment',
                    value: comment,
                    accessType: 'public',
                },
                {
                    key: 'deviceLocation',
                    value: JSON.stringify({
                        "coordinates": [long, lat],
                        "type": "Point"
                    }),
                    accessType: 'app',
                },
                {
                    key: 'withinRange',
                    value: String(isWithin20m),
                    accessType: 'private',
                },
                proximityDetail(skipProximity),
            ]
        }
        const result = await addPlantHistory(treeId, param, true)
        if (result) {
            await checkAndUpdatePlantHistory(interventionId)
            setTimeout(() => {
                navigation.replace('InterventionPreview', { id: 'preview', intervention: interventionId, sampleTree: treeId, interventionId: interventionId })
            }, 300);
        } else {
            toast.show("Error occurred")
        }
    }


    const handleHeightChange = (text: string) => {
        setHeightErrorMessage('');
        const regex = /^(?!0*(\.0+)?$)(\d+(\.\d+)?|\.\d+)$/;
        const updatedHeight = text.replace(/,/g, '.');
        const isValid = regex.test(updatedHeight)
        // Ensure there is at most one decimal point
        if (isValid) {
            setHeight(text);
            const convertedHeight = height ? getConvertedHeight(updatedHeight, isNonISUCountry) : 0;
            if (convertedHeight < DBHInMeter) {
                setDiameterLabel(i18next.t('label.measurement_basal_diameter'));
            } else {
                setDiameterLabel(i18next.t('label.measurement_DBH'));
            }
        } else {
            setHeightErrorMessage('Please provide the correct height.')
        }
    };

    const handleDiameterChange = (text: string) => {
        setWidthErrorMessage('');
        const regex = /^(?!0*(\.0+)?$)(\d+(\.\d+)?|\.\d+)$/;
        const updatedWidth = text.replace(/,/g, '.');
        const isValid = regex.test(updatedWidth)
        if (isValid) {
            setWidth(updatedWidth);
        } else {
            setWidthErrorMessage('Please provide the correct diameter.')
        }
        // Ensure there is at most one decimal point

    };

    const takePicture = () => {
        const newID = uuid()
        setImageId(newID)
        setLoading(false)
        navigation.navigate('TakePicture', {
            id: newID,
            screen: 'REMEASUREMENT_IMAGE',
        })
    }



    const handleTagChange = (text: string) => {
        setTag(text)
        setTagErrorMessage(text.trim() === treeDetails.tag_id || isValidTag(text) ? '' : i18next.t('label.tree_tag_invalid'))
    }

    // The tag before this remeasurement. Editing one that has not uploaded yet
    // must keep the tag it started from, not the one typed the first time.
    const originalTag = () => {
        const edited = isEdit ? realm.objectForPrimaryKey<History>(RealmSchema.PlantLocationHistory, historyID) : null
        return readTagChange(edited)?.from ?? treeDetails.tag_id
    }

    const validateData = (tagConfirmed?: boolean) => {
        setLoading(true)
        if (!isAlive) {
            submitHandler()
            return;
        }
        const finalTag = tag.trim()
        const isNewTag = finalTag !== treeDetails.tag_id
        if (isNewTag && !isValidTag(finalTag)) {
            setTagErrorMessage(i18next.t('label.tree_tag_invalid'))
            setLoading(false)
            return
        }
        if (isAlive && imageUri.length == 0) {
            takePicture()
            return
        }

        if (isNewTag && tagConfirmed !== true && isTagUsedOnDevice(realm, finalTag, treeId, interventionId)) {
            setShowTagUsedAlert(true)
            return
        }

        const finalHeight = height || treeDetails.specie_height
        const finalWidth = width || treeDetails.specie_diameter

        const validationObject = measurementValidation(finalHeight, finalWidth, isNonISUCountry);
        const { diameterErrorMessage, heightErrorMessage, isRatioCorrect } = validationObject;
        setHeightErrorMessage(heightErrorMessage)
        setWidthErrorMessage(diameterErrorMessage)
        if (!diameterErrorMessage && !heightErrorMessage) {
            if (isRatioCorrect) {
                submitHandler()
            } else {
                setShowOptimalAlert(true);
            }
        }
    }

    const finalResult = async (param: History, finalTag: string) => {
        if (isEdit) {
            return await EditHistory(historyID, treeId, param, finalTag)
        } else {
            return await addPlantHistory(treeId, param, false, finalTag)
        }
    }

    const statusCapture = () => {
        return isAlive ? "REMEASUREMENT_DATA_UPLOAD" : "REMEASUREMENT_EVENT_UPDATE"
    }

    const submitHandler = async (gpsValidated?: boolean) => {
        const updatedHeight = height.replace(/,/g, '.');
        const updatedWidth = width.replace(/,/g, '.');

        const finalHeight = updatedHeight || treeDetails.specie_height
        const finalWidth = updatedWidth || treeDetails.specie_diameter
        const { lat, long } = getUserLocation()
        // Weak or stale GPS cannot confirm proximity, so it must not read as "yes".
        const submitProximity = checkProximity()
        const isWithin20m = submitProximity.verdict === 'near'

        if (!gpsValidated && !isWithin20m) {
            setProximity(submitProximity)
            setShowAccuracyModal(true)
            return
        }

        // A dead tree's form has no tag field, so its tag stays as it was.
        const previousTag = originalTag()
        const finalTag = isAlive ? tag.trim() : previousTag

        const param: History = {
            history_id: uuid(),
            eventName: isAlive ? 'measurement' : 'status',
            eventDate: Date.now(),
            imageUrl: imageUri,
            cdnImageUrl: '',
            diameter: isAlive ? getConvertedDiameter(
                finalWidth,
                isNonISUCountry,
            ) : treeDetails.specie_diameter,
            height: isAlive ? getConvertedHeight(
                finalHeight,
                isNonISUCountry,
            ) : treeDetails.specie_height,
            appMetadata: '',
            status: isAlive ? '' : 'dead',
            statusReason: type.value,
            dataStatus: statusCapture(),
            parentId: treeId,
            samplePlantLocationIndex: 0,
            lastScreen: '',
            additionalDetails: [
                {
                    key: 'comment',
                    value: comment,
                    accessType: 'public',
                },
                {
                    key: 'deviceLocation',
                    value: JSON.stringify({
                        "coordinates": [long, lat],
                        "type": "Point"
                    }),
                    accessType: 'app',
                },
                {
                    key: 'withinRange',
                    value: String(isWithin20m),
                    accessType: 'private',
                },
                proximityDetail(submitProximity),
                ...(finalTag !== previousTag ? [tagChangeDetail({ from: previousTag, to: finalTag })] : []),
            ]
        }
        const result = await finalResult(param, finalTag)
        if (result) {
            // Finishes the remeasure walkthrough. Only reached once the write
            // succeeded: a measurement held back by validation or the
            // proximity alert returns above.
            guideEvent(GUIDE_FACTS.TREE_REMEASURED)
            // A saved remeasurement is a happy moment for the store review
            // card, like a saved intervention. AppRatingGate decides.
            dispatch(registerRatingEvent())
            setTimeout(async () => {
                await checkAndUpdatePlantHistory(interventionId)
            }, 300);
            setTimeout(() => {
                navigation.replace('InterventionPreview', { id: 'preview', intervention: interventionId, sampleTree: treeId, interventionId: interventionId })
            }, 1000);
        } else {
            setLoading(false)
            toast.show("Error occurred")
        }
    }


    const acceptOptimalAlert = () => {
        setShowOptimalAlert(false)
        setLoading(false)
    }

    const rejectOptimalAlert = () => {
        setShowOptimalAlert(false)
        setTimeout(() => {
            submitHandler()
        }, 1000)
    }


    const acceptTagUsedAlert = () => {
        setShowTagUsedAlert(false)
        setLoading(false)
    }

    // Next alert or save waits for this modal to close, as the ratio one does.
    const rejectTagUsedAlert = () => {
        setShowTagUsedAlert(false)
        setTimeout(() => {
            validateData(true)
        }, 1000)
    }

    if (!treeDetails) {
        return null
    }

    const imageURL = () => imageUri.length == 0 ? "Continue" : "Save"

    const acceptAccuracyAlert = () => {
        setShowAccuracyModal(false)
        setLoading(false)
    }

    const rejectAccuracyAlert = () => {
        setShowAccuracyModal(false)
        setTimeout(() => {
            submitHandler(true)
        }, (300));
    }



    return (
        <SafeAreaView style={styles.container}>
            <PlotPlantRemeasureHeader tree label={treeDetails.hid} type={'RECRUIT'} species={treeDetails.specie_name} showRemeasure={true} />
            <DeleteModal isVisible={showSkipModal} toggleModal={() => { setShowSkipModal(false) }} removeFavSpecie={handleSkip} headerLabel={"Skip Remeasurement"} noteLabel={"Do you wish to skip remeasurement of the sample tree."} primeLabel={'Skip'} secondaryLabel={'Cancel'} extra={null} />
            <ScrollView>
                <AvoidSoftInputView
                    avoidOffset={20}
                    showAnimationDuration={200}
                    style={styles.container}>
                    <View style={styles.wrapper}>
                        <GuideTarget id={GUIDE_TARGETS.REMEASURE_ALIVE} style={styles.tourFill}>
                            <PlaceHolderSwitch
                                description={'This tree is still alive'}
                                selectHandler={setIsAlive}
                                value={isAlive}
                            />
                        </GuideTarget>
                        {isAlive ? <>
                            {!!imageUri && <View style={styles.imageWrapper}><View style={styles.imageContainer}>
                                <ExpoImage.Image
                                    source={{
                                        uri: imageUri,
                                    }}
                                    style={styles.imageView}
                                    contentFit="cover"
                                />
                                <View style={styles.imageControls}>
                                    <TouchableOpacity onPress={takePicture}>
                                        <View style={[styles.iconContainer]}>
                                            <PenIcon width={SCALE_26} height={SCALE_26} />
                                        </View>
                                    </TouchableOpacity>
                                </View>
                            </View></View>}
                            <GuideTarget id={GUIDE_TARGETS.REMEASURE_MEASURE} style={styles.tourFill}>
                            <View style={styles.inputWrapper}>
                                <OutlinedTextInput
                                    placeholder={i18next.t('label.select_species_height')}
                                    changeHandler={handleHeightChange}
                                    autoFocus
                                    keyboardType={'decimal-pad'}
                                    defaultValue={convertMeasurements(treeDetails.specie_height, 'm', isNonISUCountry)}
                                    trailingText={isNonISUCountry ? i18next.t('label.select_species_feet') : 'm'}
                                    errMsg={heightErrorMessage} />
                            </View>
                            <View style={styles.inputWrapper}>
                                <OutlinedTextInput
                                    placeholder={diameterLabel}
                                    changeHandler={handleDiameterChange}
                                    keyboardType={'decimal-pad'}
                                    defaultValue={convertMeasurements(treeDetails.specie_diameter, 'cm', isNonISUCountry)}
                                    trailingText={isNonISUCountry ? i18next.t('label.select_species_inches') : 'cm'}
                                    errMsg={widthErrorMessage}
                                    info={i18next.t('label.measurement_diameter_info', {
                                        height: isNonISUCountry
                                            ? Math.round(DBHInMeter * meterToFoot * 1000) / 1000
                                            : DBHInMeter,
                                        unit: isNonISUCountry ? i18next.t('label.select_species_inches') : 'm',
                                    })}
                                />
                                <OutlinedTextInput
                                    placeholder={i18next.t('label.tree_tag')}
                                    changeHandler={handleTagChange}
                                    keyboardType={'default'}
                                    defaultValue={treeDetails.tag_id}
                                    trailingText={''}
                                    errMsg={tagErrorMessage} />
                                <OutlinedTextInput
                                    placeholder={'Comments(Optional)'}
                                    changeHandler={setComment}
                                    keyboardType={'default'}
                                    defaultValue={comment}
                                    trailingText={''} errMsg={''} />
                            </View>
                            </GuideTarget></> :
                            <>
                                <CustomDropDownPicker
                                    label={'Reason'}
                                    data={PredefineReasons}
                                    onSelect={setType}
                                    selectedValue={type}
                                />
                                <View style={styles.inputWrapper}>
                                    <OutlinedTextInput
                                        placeholder={'Comments(Optional)'}
                                        changeHandler={setComment}
                                        keyboardType={'default'}
                                        defaultValue={width}
                                        trailingText={''} errMsg={''} />
                                </View></>
                        }
                        <View style={styles.footer} />
                    </View>
                    <AlertModal
                        showSecondaryButton
                        visible={showOptimalAlert}
                        onPressPrimaryBtn={acceptOptimalAlert}
                        onPressSecondaryBtn={rejectOptimalAlert}
                        heading={i18next.t('label.not_optimal_ratio')}
                        secondaryBtnText={i18next.t('label.continue')}
                        primaryBtnText={i18next.t('label.check_again')}
                        message={i18next.t('label.not_optimal_ratio_message')}
                    />
                </AvoidSoftInputView>
            </ScrollView>
            <View style={styles.mainWrapper}>
                {treeDetails.remeasurement_requires && <CustomButton
                    label={'Skip'}
                    containerStyle={styles.btnContainer}
                    wrapperStyle={styles.skipButtonContainer}
                    labelStyle={styles.skipText}
                    pressHandler={() => { setShowSkipModal(true) }}
                />}
                <GuideTarget id={GUIDE_TARGETS.REMEASURE_SAVE} style={styles.btnContainer}>
                    <CustomButton
                        label={!isAlive ? "Save" : imageURL()}
                        pressHandler={() => validateData()}
                        loading={loading}
                        disable={loading}
                    />
                </GuideTarget>
            </View>
            <AlertModal
                showSecondaryButton
                visible={showTagUsedAlert}
                onPressPrimaryBtn={acceptTagUsedAlert}
                onPressSecondaryBtn={rejectTagUsedAlert}
                heading={i18next.t('label.tree_tag_used')}
                secondaryBtnText={i18next.t('label.continue')}
                primaryBtnText={i18next.t('label.check_again')}
                message={i18next.t('label.tree_tag_used_message', { tag: tag.trim() })}
            />
            <AlertModal
                visible={showAccuracyModal}
                heading={i18next.t('label.gps_location_warning')}
                message={
                    proximity?.verdict === 'far' && proximity.distanceM !== null
                        ? i18next.t('label.gps_remeasure_far_message', {
                            distance: Math.round(proximity.distanceM),
                            allowed: Math.round(proximity.allowedM),
                        })
                        : i18next.t('label.gps_remeasure_unsure_message')
                }
                primaryBtnText={i18next.t('label.cancel')}
                secondaryBtnText={i18next.t('label.continue')}
                onPressPrimaryBtn={acceptAccuracyAlert}
                onPressSecondaryBtn={rejectAccuracyAlert}
                showSecondaryButton={true}
            />
        </SafeAreaView>
    )
}

export default TreeRemeasurementView

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: WHITE,
    },
    mainCOntainer: {
        flex: 1,
        backgroundColor: 'red'
    },
    inputWrapper: {
        width: '95%',
    },
    // GuideTarget wraps its children in a plain View, and the form is laid out
    // with percentage widths inside a centred column. Without a width of its
    // own that wrapper sizes to its content, and a child asking for 95% of it
    // has nothing to measure against.
    tourFill: {
        width: '100%',
        alignItems: 'center',
    },
    footer: {
        width: "100%",
        height: 100,
    },
    wrapper: {
        backgroundColor: BACKDROP_COLOR,
        flex: 1,
        alignItems: 'center',
        paddingTop: 20,
    },
    mainWrapper: {
        width: '100%',
        flexDirection: 'row',
        position: 'absolute',
        bottom: 30,
        height: 80,
    },
    skipButtonContainer: {
        backgroundColor: Colors.WHITE,
        borderWidth: 1,
        borderColor: Colors.NEW_PRIMARY
    },
    skipText: {
        color: Colors.NEW_PRIMARY,
        fontSize: Typography.FONT_SIZE_18,
        fontFamily: Typography.FONT_FAMILY_REGULAR
    },
    btnContainer: {
        flex: 1,
        height: 70,
    },
    btnMinorContainer: {
        width: '100%',
        height: 70,
        flexDirection: 'row',
        alignItems: 'center',
        position: 'absolute',
        bottom: 30,
        justifyContent: 'center'
    },
    btnWrapper: {
        width: '48%',
    },
    imageWrapper: {
        width: '100%',
        justifyContent: "center",
        alignItems: 'center',
    },
    imageContainer: {
        width: '90%',
        borderRadius: 50,
        aspectRatio: 1
    },
    imageView: {
        borderRadius: 12,
        width: '100%',
        height: '100%',
        backgroundColor: Colors.TEXT_COLOR,
        aspectRatio: 1
    },
    imageControls: {
        position: 'absolute',
        top: 10,
        right: 10,

    },
    iconContainer: {
        backgroundColor: Colors.WHITE,
        borderRadius: 8,
        width: SCALE_36,
        height: SCALE_36,
        justifyContent: 'center',
        alignItems: 'center',
        marginVertical: 8
    },
})