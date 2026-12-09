import { StyleSheet, Text, View } from 'react-native'
import React from 'react'
import i18next from 'src/locales/index'
import { Colors, Typography } from 'src/utils/constants'
import CustomButton from '../common/CustomButton'
import useGpsStatus from 'src/hooks/useGpsStatus'
import { requestPreciseLocation, turnOnLocationServices } from 'src/hooks/useLocationPermission'

interface Props {
    closeModal: () => void
}

const GpsAccuracyInfoContent = (props: Props) => {
    const { closeModal } = props;
    const status = useGpsStatus();

    // The two states the user can fix and the app cannot. Each gets its own
    // line and a button that goes straight to the fix, because "Approx." on
    // the tile names the problem but used to offer no way out of it.
    const fix = status.kind === 'approx'
        ? { message: i18next.t('label.gps_precise_off_message'), label: i18next.t('label.gps_turn_on_precise'), action: requestPreciseLocation }
        : status.kind === 'off'
            ? { message: i18next.t('label.gps_services_off_message'), label: i18next.t('label.gps_turn_on_location'), action: turnOnLocationServices }
            : null

    const runFix = async () => {
        if (!fix) return
        closeModal()
        await fix.action()
    }

    return (
        <View style={styles.contentContainer}>
            <Text
                style={{
                    color: '#000000',
                    fontFamily: Typography.FONT_FAMILY_BOLD,
                    fontSize: Typography.FONT_SIZE_18,
                    paddingBottom: 18,
                }}>
                {i18next.t('label.gps_accuracy')}
            </Text>
            {fix && (
                <Text style={[styles.accuracyModalText, styles.fixText]}>
                    {fix.message}
                </Text>
            )}
            <Text style={[styles.accuracyModalText, { marginBottom: 16 }]}>
                {i18next.t('label.gps_accuracy_meaning')}
            </Text>
            <Text style={[styles.accuracyModalText, { marginBottom: 16 }]}>
                {i18next.t('label.accuracy_info')}
            </Text>
            <Text style={styles.accuracyModalText}>
                <Text style={{ color: '#87B738', fontFamily: Typography.FONT_FAMILY_BOLD }}>
                    {i18next.t('label.green')}
                </Text>{' '}
                {i18next.t('label.green_info')}
            </Text>
            <Text style={styles.accuracyModalText}>
                <Text style={{ color: '#CBBB03', fontFamily: Typography.FONT_FAMILY_BOLD }}>
                    {i18next.t('label.yellow')}
                </Text>{' '}
                {i18next.t('label.yellow_info')}
            </Text>
            <Text style={styles.accuracyModalText}>
                <Text style={{ color: '#FF0000', fontFamily: Typography.FONT_FAMILY_BOLD }}>
                    {i18next.t('label.red')}
                </Text>{' '}
                {i18next.t('label.red_info')}
            </Text>
            <Text style={[styles.accuracyModalText, { marginTop: 16 }]}>
                {i18next.t('label.gps_tip_average')}
            </Text>
            {fix && (
                <CustomButton
                    hideFadeIn
                    label={fix.label} pressHandler={runFix}
                    containerStyle={{ width: '100%', height: 70, bottom: 0, marginTop: 20 }}
                />
            )}
            <CustomButton
                hideFadeIn
                label={i18next.t('label.close')} pressHandler={closeModal}
                containerStyle={{ width: '100%', height: 70, bottom: 0, marginTop: fix ? 0 : 20 }}
            />
        </View>
    )
}

export default GpsAccuracyInfoContent

const styles = StyleSheet.create({
    contentContainer: {
        borderRadius: 10,
        justifyContent: "center",
        alignItems: 'center'
    },
    accuracyModalText: {
        color: '#000000',
        lineHeight: Typography.LINE_HEIGHT_20,
        fontFamily: Typography.FONT_FAMILY_REGULAR,
        fontSize: Typography.FONT_SIZE_14,
        width: '100%',
        paddingLeft: '5%'
    },
    fixText: {
        color: Colors.LIGHT_RED,
        fontFamily: Typography.FONT_FAMILY_BOLD,
        marginBottom: 16,
    },
})
