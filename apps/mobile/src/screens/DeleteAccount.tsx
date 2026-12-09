import { StyleSheet, Text, View } from 'react-native'
import React, { useEffect, useState } from 'react'
import Header from 'src/components/common/Header'
import { Colors, Typography } from 'src/utils/constants'
import CustomButton from 'src/components/common/CustomButton'
import { scaleFont, scaleSize } from 'src/utils/constants/mixins'
import { SafeAreaView } from 'react-native-safe-area-context'
import { FONT_FAMILY_BOLD } from 'src/utils/constants/typography'
import { RootState } from 'src/store'
import { useDispatch, useSelector } from 'react-redux'
import { TEXT_COLOR } from 'src/utils/constants/colors'
import { deleteAccount } from 'src/api/api.fetch'
import { useToast } from 'react-native-toast-notifications'
import useAuthentication from 'src/hooks/useAuthentication'
import { updateUserLogin, logoutAppUser, updateNewIntervention } from 'src/store/slice/appStateSlice'
import { resetProjectState } from 'src/store/slice/projectStateSlice'
import { resetUserDetails } from 'src/store/slice/userStateSlice'
import DeleteModal from 'src/components/common/DeleteModal'
import { useNavigation } from '@react-navigation/native'
import { StackNavigationProp } from '@react-navigation/stack'
import { RootStackParamList } from 'src/types/type/navigation.type'
import openWebView from 'src/utils/helpers/appHelper/openWebView'
import i18next from 'src/locales/index'
import { usePostHog } from 'posthog-react-native'
import { captureAnalyticsEvent, AnalyticsEvents } from 'src/utils/analytics'


const DeleteAccount = () => {
  const { email, name } = useSelector((state: RootState) => state.userState)
  const [timer, setTimer] = useState(10)
  const [loading, setLoading] = useState(false)
  const [subModal, setSubModal] = useState(false)
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>()

  const toast = useToast()
  const posthog = usePostHog()
  useEffect(() => {
    if (timer > 0) {
      setTimeout(() => {
        setTimer(prev => prev - 1)
      }, 1300);
    }
  }, [timer])
  
  const { logoutUser } = useAuthentication()
  const dispatch = useDispatch()

  const handleDelete = async () => {
    try {
      if (timer > 0) {
        toast.show("You can delete in " + timer + " seconds", { placement: 'center' })
        return;
      }
      if(loading){
        return
      }
      setLoading(true)
      const result = await deleteAccount()
      if(result && !result.success){
        setSubModal(true)
        return
      }
      if(result?.success){
        captureAnalyticsEvent(posthog, AnalyticsEvents.ACCOUNT_DELETED)
        toast.show("Account Deleted")
        // The account is gone whatever happens next. A logout that fails (the
        // user closes the sign-out browser on iOS, say) must not land in the
        // catch below and report "Account was not deleted".
        try {
          await logoutUser()
        } catch (logoutError) {
          console.error('Logout after account deletion failed', logoutError)
        }
        dispatch(resetProjectState())
        dispatch(updateUserLogin(false))
        dispatch(resetUserDetails())
        dispatch(logoutAppUser())
        dispatch(updateNewIntervention())
        navigation.goBack()
      }else{
        setLoading(false)
        toast.show("Something went wrong")
      }
    } catch (error) {
      toast.show("Account was not deleted \nSomething went wrong")
      navigation.goBack()
    }
  }

  const openWeb=()=>{
    openWebView(`https://web.plant-for-the-planet.org/en/profile/delete-account`);
    navigation.goBack()
  }

  const closeSubModal=()=>{
    setSubModal(false)
    navigation.goBack()
  }


  return (
    <SafeAreaView style={styles.wrapper} edges={['top']}>
      <Header label="Delete Account" />
      <View style={styles.container}>
        <Text style={styles.header}>{i18next.t("label.delete_acc_header")}</Text>
        <Text style={styles.section}>
          {i18next.t("label.click_agree")}
        </Text>
        <Text style={[styles.section, { textDecorationStyle: 'solid', fontFamily: FONT_FAMILY_BOLD, }]}>
          {i18next.t('label.delete_acc_imp_note')}
        </Text>
        <Text>
          {'\n'}
        </Text>
        <Text style={[styles.section, { color: "tomato" }]}>{i18next.t("label.delete_info_note_1")} <Text style={{ fontFamily: FONT_FAMILY_BOLD }}>{email || name}</Text> {i18next.t("label.delete_info_note_2")}</Text>
      </View>
      <CustomButton
        label={timer > 0 ? <Text>
          {i18next.t("label.delete_in")} {timer} seconds
        </Text> : "Delete Now"}
        containerStyle={styles.btnContainer}
        pressHandler={handleDelete}
        wrapperStyle={timer > 0 ? { backgroundColor: 'lightgray' } : { backgroundColor: 'tomato' }}
        loading={loading}
        disable={timer > 0}
      />
      <DeleteModal isVisible={subModal} toggleModal={()=>{setSubModal(prev=>!prev)}} removeFavSpecie={openWeb} headerLabel={'Further steps required'} noteLabel={'Your account cannot be deleted as there might be Projects linked or you have balance in your account. \nPlease press Continue to resolve this before Deleting account.'} primeLabel={'Continue'} secondaryLabel={'Close'}  secondaryHandler={closeSubModal}
      extra={undefined}/>
    </SafeAreaView>
  )
}

export default DeleteAccount

const styles = StyleSheet.create({
  wrapper: {
    flex: 1,
    backgroundColor: Colors.WHITE
  },
  container: {
    flex: 1,
    backgroundColor: Colors.BACKDROP_COLOR,
    width: '100%',
    paddingHorizontal: '5%'
  },
  header: {
    fontSize: Typography.FONT_SIZE_18,
    color: Colors.DARK_TEXT_COLOR,
    fontFamily: Typography.FONT_FAMILY_BOLD,
    marginBottom: 10,
    marginTop:20
  },
  section: {
    fontSize: Typography.FONT_SIZE_16,
    color: Colors.TEXT_COLOR,
    fontFamily: Typography.FONT_FAMILY_REGULAR,
    marginBottom: 10
  },
  btnContainer: {
    width: '100%',
    height: scaleSize(70),
    position: 'absolute',
    bottom: 30,
  },
  timerLabel: {
    justifyContent: 'center',
    alignItems: 'center',
    color: TEXT_COLOR,
    backgroundColor: "#fff",
    textAlignVertical: 'center',
    textAlign: 'center'
  },
  secondWrapper: {
    fontSize: scaleFont(16),
    color: Colors.WHITE,
    letterSpacing: 0.2,
    fontFamily: Typography.FONT_FAMILY_BOLD,
  }
})
