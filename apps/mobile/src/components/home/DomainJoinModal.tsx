import React, { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import Modal from 'react-native-modal'
import { Ionicons } from '@expo/vector-icons'
import { useDispatch, useSelector } from 'react-redux'
import { useToast } from 'react-native-toast-notifications'
import store, { RootState } from 'src/store'
import {
  updateDomainJoinMatch,
  updateDomainJoinVisible,
  updateNoTeamProjects,
} from 'src/store/slice/tempStateSlice'
import { updateCurrentProject, updateProjectSite, updateProjectState } from 'src/store/slice/projectStateSlice'
import { getDomainJoinMatch, getUserProjects, joinProjectByDomain } from 'src/api/api.fetch'
import useProjectManagement from 'src/hooks/realm/useProjectManagement'
import { dismissDomainJoin, hasTeamProject, isDomainJoinDismissed } from 'src/utils/helpers/domainJoinStorage'
import { DomainJoinMatch } from 'src/types/interface/slice.interface'
import i18next from 'src/locales/index'
import { Typography } from 'src/utils/constants'

// One-click join for users whose email domain belongs to a project and who
// are not on a team yet.
//
// When it checks: signed in, the last project fetch held no project except
// perhaps the personal one (ProjectModal sets `noTeamProjects`), and no invite
// deep link on screen. The personal project is ignored on purpose: the app
// creates it by itself while syncing unassigned data, often before the user
// has seen this offer. The server decides whether the user qualifies; this
// only asks once per session per user and shows what comes back. The check
// runs again only after the user has been on a team and left it.
//
// The popup opens on its own unless the user chose "Not now" for that project
// before. ProjectModal can always reopen it.
const DomainJoinModal = () => {
  const dispatch = useDispatch()
  const toast = useToast()
  const { addAllProjects } = useProjectManagement()

  const isLoggedIn = useSelector((state: RootState) => state.appState.isLoggedIn)
  const userEmail = useSelector((state: RootState) => state.userState.email)
  const { noTeamProjects, domainJoinMatch: match, domainJoinVisible, inviteId } = useSelector(
    (state: RootState) => state.tempState,
  )

  const [joining, setJoining] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [offerGone, setOfferGone] = useState(false)
  const checkedFor = useRef<string | null>(null)

  const userKey = userEmail || 'signed-in'

  const resetLocal = () => {
    setError(null)
    setOfferGone(false)
  }

  useEffect(() => {
    if (!isLoggedIn) {
      checkedFor.current = null
      dispatch(updateDomainJoinMatch(null))
      dispatch(updateDomainJoinVisible(false))
      dispatch(updateNoTeamProjects(false))
      return
    }

    // The user is on a team now (synced, invited, or just joined). Drop the
    // offer, and allow a fresh check if the list ever goes empty again.
    if (!noTeamProjects) {
      checkedFor.current = null
      if (store.getState().tempState.domainJoinMatch) dispatch(updateDomainJoinMatch(null))
      if (store.getState().tempState.domainJoinVisible) dispatch(updateDomainJoinVisible(false))
      return
    }

    // Let an invite link finish first. If it is declined, this runs again.
    if (inviteId) return

    if (checkedFor.current === userKey) return
    checkedFor.current = userKey

    const check = async () => {
      const { response, success } = await getDomainJoinMatch()
      const found: DomainJoinMatch | null = success ? response?.data?.match ?? null : null

      // The world may have moved on while the request was out.
      const now = store.getState()
      if (!now.appState.isLoggedIn || !now.tempState.noTeamProjects) return

      if (!success) {
        // Network or server trouble. Allow another try later this session.
        checkedFor.current = null
        return
      }

      dispatch(updateDomainJoinMatch(found))
      if (found && !(await isDomainJoinDismissed(userKey, found.projectUid))) {
        dispatch(updateDomainJoinVisible(true))
      }
    }
    check()
  }, [isLoggedIn, noTeamProjects, inviteId, userKey, dispatch])

  // Pull the new project into Realm and make it the current one, the same way
  // an accepted invite does.
  const refreshProjectsAfterJoin = async (projectUid: string) => {
    const { responseData, responseError } = await getUserProjects()
    if (responseError || !Array.isArray(responseData)) return
    const result = await addAllProjects(responseData)
    if (!result) return
    dispatch(updateProjectState(true))
    dispatch(updateNoTeamProjects(!hasTeamProject(responseData)))
    const joined = responseData.find((p: any) => p?.properties?.id === projectUid) ?? responseData[0]
    if (joined) {
      dispatch(updateCurrentProject({ name: joined.properties.name, id: joined.properties.id }))
      dispatch(updateProjectSite({ name: '', id: '' }))
    }
  }

  const handleJoin = async () => {
    if (!match || joining) return
    setJoining(true)
    resetLocal()
    try {
      const { response, success } = await joinProjectByDomain(match.projectUid)
      if (success && response?.code === 'domain_join_accepted') {
        const projectName = match.projectName
        await refreshProjectsAfterJoin(match.projectUid)
        dispatch(updateDomainJoinVisible(false))
        dispatch(updateDomainJoinMatch(null))
        toast.show(response?.message || i18next.t('label.domain_join_success', { projectName }))
      } else if (response?.code === 'domain_join_not_available') {
        setOfferGone(true)
        setError(i18next.t('label.domain_join_no_longer'))
      } else {
        setError(response?.message || i18next.t('label.domain_join_error'))
      }
    } catch {
      setError(i18next.t('label.domain_join_error'))
    } finally {
      setJoining(false)
    }
  }

  const handleNotNow = async () => {
    if (match) await dismissDomainJoin(userKey, match.projectUid)
    dispatch(updateDomainJoinVisible(false))
    resetLocal()
  }

  // The server said no: the offer is stale. Forget it so the empty project list
  // stops showing a Join row for it.
  const handleCloseGone = () => {
    dispatch(updateDomainJoinVisible(false))
    dispatch(updateDomainJoinMatch(null))
    resetLocal()
  }

  const isVisible = domainJoinVisible && !!match && !inviteId

  return (
    <Modal
      isVisible={isVisible}
      animationIn="slideInUp"
      animationOut="slideOutDown"
      backdropOpacity={0.6}
      propagateSwipe
      style={styles.modal}
      onBackButtonPress={offerGone ? handleCloseGone : handleNotNow}
    >
      <View style={styles.container}>
        <View style={styles.handleBar} />

        <View style={styles.iconContainer}>
          <View style={styles.iconWrapper}>
            <Ionicons name="people-outline" size={42} color="#007A49" />
          </View>
        </View>

        <Text style={styles.title}>{i18next.t('label.domain_join_title')}</Text>
        {match && (
          <Text style={styles.description}>
            {i18next.t('label.domain_join_desc', { domain: match.domain })}
          </Text>
        )}

        {match && !offerGone && (
          <>
            <View style={styles.projectContainer}>
              <Text style={styles.projectLabel}>{i18next.t('label.domain_join_project_label')}</Text>
              <Text style={styles.projectName}>{match.projectName}</Text>
              {!!match.projectDescription && (
                <ScrollView style={styles.projectDescriptionScroll} nestedScrollEnabled showsVerticalScrollIndicator>
                  <Text style={styles.projectDescription}>{match.projectDescription}</Text>
                </ScrollView>
              )}
            </View>

            <View style={styles.metaContainer}>
              <View style={styles.metaRow}>
                <Ionicons name="business-outline" size={20} color="#666666" />
                <View style={styles.metaContent}>
                  <Text style={styles.metaLabel}>{i18next.t('label.domain_join_workspace_label')}</Text>
                  <Text style={styles.metaValue}>{match.workspaceName}</Text>
                </View>
              </View>
              <View style={styles.metaRow}>
                <Ionicons name="people-circle-outline" size={20} color="#666666" />
                <View style={styles.metaContent}>
                  <Text style={styles.metaLabel}>{i18next.t('label.domain_join_members_label')}</Text>
                  <Text style={styles.metaValue}>{match.memberCount}</Text>
                </View>
              </View>
              <View style={styles.metaRow}>
                <Ionicons name="shield-checkmark-outline" size={20} color="#666666" />
                <View style={styles.metaContent}>
                  <Text style={styles.metaLabel}>{i18next.t('label.domain_join_role_label')}</Text>
                  <Text style={styles.metaValue}>{i18next.t('label.domain_join_role_value')}</Text>
                </View>
              </View>
            </View>
          </>
        )}

        {error && (
          <View style={styles.errorContainer}>
            <Ionicons name="alert-circle-outline" size={20} color="#D32F2F" />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        )}

        {offerGone ? (
          <View style={styles.buttonContainer}>
            <TouchableOpacity style={[styles.button, styles.acceptButton]} onPress={handleCloseGone} activeOpacity={0.8}>
              <Text style={styles.acceptButtonText}>{i18next.t('label.domain_join_close')}</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.buttonContainer}>
            <TouchableOpacity
              style={[styles.button, styles.declineButton]}
              onPress={handleNotNow}
              disabled={joining}
              activeOpacity={0.8}
            >
              <Text style={styles.declineButtonText}>{i18next.t('label.domain_join_not_now')}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.button, styles.acceptButton, joining && styles.acceptButtonDisabled]}
              onPress={handleJoin}
              disabled={joining}
              activeOpacity={0.8}
            >
              {joining ? (
                <View style={styles.buttonContent}>
                  <ActivityIndicator color="#FFFFFF" size="small" />
                  <Text style={styles.acceptButtonText}>{i18next.t('label.domain_join_joining')}</Text>
                </View>
              ) : (
                <View style={styles.buttonContent}>
                  <Ionicons name="checkmark-circle-outline" size={22} color="#FFFFFF" />
                  <Text style={styles.acceptButtonText}>{i18next.t('label.domain_join_join')}</Text>
                </View>
              )}
            </TouchableOpacity>
          </View>
        )}
      </View>
    </Modal>
  )
}

export default DomainJoinModal

// Same look as the invite popup (DeepLinkModal), so both offers read as one family.
const styles = StyleSheet.create({
  modal: {
    justifyContent: 'flex-end',
    margin: 0,
  },
  container: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 24,
    paddingTop: 12,
    paddingBottom: 40,
  },
  handleBar: {
    width: 40,
    height: 4,
    backgroundColor: '#E0E0E0',
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 24,
  },
  iconContainer: {
    alignItems: 'center',
    marginBottom: 20,
  },
  iconWrapper: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: '#F0F9F5',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#E8F5EC',
  },
  title: {
    fontSize: Typography.FONT_SIZE_26,
    fontWeight: '700',
    color: '#1A1A1A',
    textAlign: 'center',
    marginBottom: 12,
  },
  description: {
    fontSize: Typography.FONT_SIZE_16,
    color: '#666666',
    textAlign: 'center',
    lineHeight: Typography.LINE_HEIGHT_24,
    marginBottom: 24,
    paddingHorizontal: 4,
  },
  projectContainer: {
    backgroundColor: '#F0F9F5',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#E8F5EC',
  },
  projectLabel: {
    fontSize: Typography.FONT_SIZE_12,
    color: '#666666',
    marginBottom: 4,
    fontWeight: '500',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  projectName: {
    fontSize: Typography.FONT_SIZE_20,
    fontWeight: '700',
    color: '#007A49',
    marginBottom: 4,
  },
  projectDescriptionScroll: {
    maxHeight: 120,
  },
  projectDescription: {
    fontSize: Typography.FONT_SIZE_14,
    color: '#666666',
    lineHeight: Typography.LINE_HEIGHT_20,
  },
  metaContainer: {
    marginBottom: 24,
    gap: 12,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 4,
  },
  metaContent: {
    flex: 1,
  },
  metaLabel: {
    fontSize: Typography.FONT_SIZE_12,
    color: '#999999',
    marginBottom: 2,
    fontWeight: '500',
  },
  metaValue: {
    fontSize: Typography.FONT_SIZE_15,
    color: '#1A1A1A',
    fontWeight: '600',
  },
  errorContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFEBEE',
    padding: 12,
    borderRadius: 8,
    marginBottom: 20,
    gap: 8,
  },
  errorText: {
    flex: 1,
    fontSize: Typography.FONT_SIZE_14,
    color: '#D32F2F',
    lineHeight: Typography.LINE_HEIGHT_20,
  },
  buttonContainer: {
    flexDirection: 'row',
    gap: 12,
  },
  button: {
    flex: 1,
    height: 56,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  declineButton: {
    backgroundColor: '#F5F5F5',
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
  declineButtonText: {
    fontSize: Typography.FONT_SIZE_17,
    fontWeight: '600',
    color: '#666666',
  },
  acceptButton: {
    backgroundColor: '#007A49',
    shadowColor: '#007A49',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 6,
  },
  acceptButtonDisabled: {
    backgroundColor: '#A0C4B4',
    shadowOpacity: 0.1,
    elevation: 2,
  },
  buttonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  acceptButtonText: {
    fontSize: Typography.FONT_SIZE_17,
    fontWeight: '600',
    color: '#FFFFFF',
  },
})
