import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import React from 'react'
import SingleTreeIcon from 'assets/images/svg/RoundTreeIcon.svg'
import RecruitTreeIcon from 'assets/images/svg/RecruitTreeIcon.svg'
import AddIcon from 'assets/images/svg/AddIcon.svg'

import { Colors, Typography } from 'src/utils/constants'
import DividerDot from '../common/DividerDot'
import { PlantedPlotSpecies } from 'src/types/interface/slice.interface'
import i18next from 'src/locales/index'
import { isPlantDue } from 'src/remeasurement/dueTrees'
import { useDueState } from 'src/remeasurement/dueStore'
import { formatRelativeTimeCustom } from 'src/utils/helpers/appHelper/dataAndTimeHelper'
interface Props {
    item: PlantedPlotSpecies
    handleSelection: (plantID: string) => void,
}

const PlantPlotCards = (props: Props) => {
    const { handleSelection, item } = props;
    const due = isPlantDue(useDueState(), item, Date.now())
    const plantImage = [...item.timeline].reverse().find(t => t.image)?.image ?? ''
    const handlePlantSelection = () => {
        handleSelection(item.plot_plant_id)
    }
    return (
        <View style={styles.container}>
            <TouchableOpacity style={styles.wrapper} onPress={handlePlantSelection}>
                <View style={styles.avatar}>
                    {plantImage ? (
                        <Image source={{ uri: plantImage }} style={styles.avatarImage} />
                    ) : (
                        item.type === 'PLANTED' ? <SingleTreeIcon /> : <RecruitTreeIcon />
                    )}
                </View>
                <View style={styles.sectionWrapper}>
                    <View style={styles.sectionHeader}>
                        {item.tag.length > 0 && <><Text style={styles.idLabel}>{item.tag}</Text>
                            <DividerDot width={20} height={20} size={20} color={Colors.DARK_TEXT_COLOR} /></>}
                        <Text style={styles.dateLabel}>{formatRelativeTimeCustom(item.details_updated_at)}</Text>
                    </View>
                    <View style={styles.sectionHeader}>
                        <Text style={styles.plantedLabel}>{item.type === 'PLANTED' ? "Planted" : "Recruit"}</Text>
                        <DividerDot width={20} height={20} size={20} color={Colors.DARK_TEXT_COLOR} />
                        <Text style={styles.speciesLabel}>{item.scientificName}</Text>
                    </View>
                    {due && <Text style={styles.dueLabel}>{i18next.t('label.remeasure_due')}</Text>}
                </View>
                <View style={[styles.addIconWrapper, { backgroundColor: item.type === 'PLANTED' ? Colors.NEW_PRIMARY : Colors.RECRUIT_PLANT_THEME }]}>
                    <AddIcon fill={Colors.WHITE} />
                </View>
            </TouchableOpacity>
        </View>
    )
}

export default PlantPlotCards

const styles = StyleSheet.create({
    container: {
        width: '100%',
        alignItems: 'center',
        justifyContent: 'center', paddingVertical: 10
    },
    wrapper: {
        width: '90%',
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 10,
        backgroundColor: Colors.WHITE,
        marginVertical: 5,
        borderRadius: 10
    },
    sectionWrapper: {
        flex: 1,
        marginLeft: 10
    },
    sectionHeader: {
        width: '100%',
        alignItems: 'center',
        flexDirection: 'row'
    },
    avatar: {
        width: 50,
        height: 50,
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: Colors.NEW_PRIMARY + '1A',
        borderRadius: 8,
        marginLeft: 10
    },
    avatarImage: {
        width: 50,
        height: 50,
        borderRadius: 8,
    },
    idLabel: {
        fontSize: Typography.FONT_SIZE_16,
        fontFamily: Typography.FONT_FAMILY_SEMI_BOLD,
        color: Colors.DARK_TEXT_COLOR
    },
    dateLabel: {
        fontSize: Typography.FONT_SIZE_14,
        fontFamily: Typography.FONT_FAMILY_REGULAR,
        color: Colors.DARK_TEXT_COLOR
    },
    plantedLabel: {
        fontSize: Typography.FONT_SIZE_14,
        fontFamily: Typography.FONT_FAMILY_REGULAR,
        color: Colors.TEXT_COLOR
    },
    speciesLabel: {
        fontSize: Typography.FONT_SIZE_14,
        fontFamily: Typography.FONT_FAMILY_ITALIC,
        color: Colors.TEXT_COLOR
    },
    dueLabel: {
        fontSize: Typography.FONT_SIZE_12,
        fontFamily: Typography.FONT_FAMILY_SEMI_BOLD,
        color: '#C2410C'
    },
    addIconWrapper: {
        width: 25,
        height: 25,
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: Colors.NEW_PRIMARY,
        borderRadius: 8,
        marginRight: 10
    }
})