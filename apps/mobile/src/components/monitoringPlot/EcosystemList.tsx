import React, { useState } from 'react'
import { FlatList, StyleSheet } from 'react-native'
import { Colors } from 'src/utils/constants'
import EcosystemCard from './EcosystemCard'
import EcosystemListHeader from './EcosystemListHeader'
import CustomButton from '../common/CustomButton'
import { useNavigation } from '@react-navigation/native'
import { StackNavigationProp } from '@react-navigation/stack'
import { RootStackParamList } from 'src/types/type/navigation.type'
import { MonitoringPlot } from 'src/types/interface/slice.interface'
import EmptyIcon from 'assets/images/svg/EmptyObsIcon.svg'
import EmptyStaticScreen from '../common/EmptyStaticScreen'



interface Props {
    plotID: string
    data: MonitoringPlot
}

const EcosystemList = ({ plotID, data }: Props) => {
    const [selectedLabel, setSelectedLabel] = useState('all')
    const navigation = useNavigation<StackNavigationProp<RootStackParamList>>()
    const handleNav = () => {
        navigation.navigate('AddObservationForm', { id: plotID })
    }

    // Picked while drawing, not kept in state: a corrected or deleted observation is
    // gone from the database at once, and drawing one that is gone crashes the app.
    // Each label is the name of its type in small letters.
    const observationData = selectedLabel === 'all'
        ? data.observations
        : data.observations.filter(el => el.type === selectedLabel.toUpperCase())

    return (
        <>
            <FlatList
                data={observationData}
                renderItem={({ item }) => (<EcosystemCard item={item} plotId={plotID} />)}
                ListEmptyComponent={<EmptyStaticScreen label={'No Observation to Show'} note={'Tap the button below to add \nnew observation.'}
                    marginTop={{ marginTop: '20%' }}
                    image={<EmptyIcon />} />}
                ListHeaderComponent={<EcosystemListHeader
                    item={data.observations}
                    onPress={setSelectedLabel} selectedLabel={selectedLabel} />}
                contentContainerStyle={styles.container} />
            <CustomButton
                label="Add Observation"
                containerStyle={styles.btnContainer}
                pressHandler={handleNav}
                hideFadeIn
                showAdd
            />
        </>
    )
}

export default EcosystemList

const styles = StyleSheet.create({
    container: {
        backgroundColor: Colors.BACKDROP_COLOR,
    },
    btnContainer: {
        width: '100%',
        height: 70,
        position: 'absolute',
        bottom: 20,
    },
})

