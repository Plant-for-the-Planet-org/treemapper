import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import React from 'react'
import LayerBackDrop from 'assets/images/svg/LayerBackdrop.svg'
import { Colors, Typography } from 'src/utils/constants'
import { scaleFont } from 'src/utils/constants/mixins'
import AddIcon from 'assets/images/svg/AddIcon.svg'
import { useNavigation } from '@react-navigation/native'
import { StackNavigationProp } from '@react-navigation/stack'
import { RootStackParamList } from 'src/types/type/navigation.type'
import i18next from 'src/locales/index'
import GuideTarget from 'src/components/guide/GuideTarget'
import { GUIDE_TARGETS } from 'src/guide/guides'

const OfflineMapHeader = () => {
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>()
  const addNewMap = () => {
    navigation.navigate('OfflineMapSelection')
  }

  return (
    <View style={styles.container}>
      <View style={styles.backdrop}>
        <LayerBackDrop />
      </View>
      <Text style={styles.headerLabel}>{i18next.t('label.add_offline_map_area')}</Text>
      <Text style={styles.note}>
        {i18next.t('label.add_area_note')}
      </Text>
      <GuideTarget id={GUIDE_TARGETS.OFFLINE_ADD}>
        <TouchableOpacity style={styles.btnContainer} onPress={addNewMap}>
          <AddIcon style={styles.btnIcon} fill={Colors.WHITE} />
          <Text style={styles.btnLabel}>{i18next.t("label.add_area")}</Text>
        </TouchableOpacity>
      </GuideTarget>
    </View>
  )
}

export default OfflineMapHeader

const styles = StyleSheet.create({
  container: {
    justifyContent: 'center',
    alignItems: 'center',
    height: '30%',
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    backgroundColor: Colors.NEW_PRIMARY + '1A',
    zIndex: -1,
    borderBottomLeftRadius: 40,
    borderBottomRightRadius: 40,
    width: '100%',
    justifyContent: 'flex-end',
    height: '100%',
    paddingBottom: 12,
  },
  headerLabel: {
    fontFamily: Typography.FONT_FAMILY_BOLD,
    color: Colors.BLACK,
    fontSize: scaleFont(18),
    marginTop: 30,
    marginBottom: 10,
  },
  note: {
    fontFamily: Typography.FONT_FAMILY_REGULAR,
    color: Colors.BLACK,
    fontSize: scaleFont(14),
    lineHeight: Typography.LINE_HEIGHT_20,
    textAlign: 'center',
  },
  btnContainer: {
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 12,
    backgroundColor: Colors.NEW_PRIMARY,
    paddingHorizontal: 24,
    paddingVertical: 13,
    marginBottom: 20,
    flexDirection: 'row',

  },
  btnIcon: {
    marginRight: 10,
  },
  btnLabel: {
    fontFamily: Typography.FONT_FAMILY_BOLD,
    color: Colors.WHITE,
    fontSize: scaleFont(14),
  },
})
