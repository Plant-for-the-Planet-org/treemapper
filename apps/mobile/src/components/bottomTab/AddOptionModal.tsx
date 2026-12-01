import {
  StyleSheet,
  TouchableOpacity,
  View,
  Text,
  useWindowDimensions,
} from 'react-native'
import Animated, {
  useAnimatedStyle,
  useDerivedValue,
  withTiming,
} from 'react-native-reanimated'

import { StackNavigationProp } from '@react-navigation/stack'
import React, { useMemo } from 'react'
import i18next from 'src/locales'
import * as Colors from 'src/utils/constants/colors'
import * as Typography from 'src/utils/constants/typography'
import { scaleFont, scaleSize } from 'src/utils/constants/mixins'
import { useNavigation } from '@react-navigation/native'
import { RootStackParamList } from 'src/types/type/navigation.type'
import { SCALE_24 } from 'src/utils/constants/spacing'

import SingleTreeIcon from 'assets/images/svg/RoundTreeIcon.svg'
import MultipleTreeIcon from 'assets/images/svg/MultipleTreeIcon.svg'
import Intervention from 'assets/images/svg/InterventionIcon.svg'
import ChartIcon from 'assets/images/svg/ChartIcon.svg'
import CrossArrow from 'assets/images/svg/CrossArrowIcon.svg'
import PatrolIcon from 'assets/images/svg/PatrolIcon.svg'
import { useToast } from 'react-native-toast-notifications'
import { useDispatch, useSelector } from 'react-redux'
import { RootState } from 'src/store'
import EyeIcon from 'assets/images/svg/EyeIcon.svg'
import { updateProjectModal } from 'src/store/slice/displayMapSlice'
import useLocationPermission from 'src/hooks/useLocationPermission'
import { TourTarget } from '@wrack/react-native-tour-guide'
import useInterventionTour, { useTourAction } from 'src/hooks/useInterventionTour'
import { TOUR_TARGETS, TOUR_STEPS } from 'src/utils/tour/interventionTour'
import useMonitoringPlotTour from 'src/hooks/useMonitoringPlotTour'
import { PLOT_TOUR_STEPS, PLOT_TOUR_TARGETS } from 'src/utils/tour/monitoringPlotTour'
import useCreateSiteTour from 'src/hooks/useCreateSiteTour'
import { SITE_TOUR_STEPS, SITE_TOUR_TARGETS } from 'src/utils/tour/createSiteTour'
import useMultiTreeTour from 'src/hooks/useMultiTreeTour'
import { MULTI_TOUR_STEPS, MULTI_TOUR_TARGETS } from 'src/utils/tour/multiTreeTour'
import useAppMode from 'src/hooks/useAppMode'
import { useQuery } from '@realm/react'
import { RealmSchema } from 'src/types/enum/db.enum'


interface Props {
  visible: boolean
  setVisible: (val: boolean) => void
}

const AddOptionModal = (props: Props) => {
  const heightValue = useDerivedValue(() => {
    return withTiming(props.visible ? 0 : 600, { duration: 500 })
  }, [props.visible])
  const { userCurrentLocation } = useLocationPermission()
  const currentProject = useSelector((state: RootState) => state.projectState.currentProject)
  const userType = useSelector((state: RootState) => state.userState.type)
  const GPSLocation = useSelector((state: RootState) => state.gpsState.user_location)
  const showPlotFeature = useSelector((state: RootState) => state.userState.showPlotFeature)
  const { advanceIfOn } = useInterventionTour()
  const { advanceIfOn: advancePlotTour } = useMonitoringPlotTour()
  const { advanceIfOn: advanceSiteTour } = useCreateSiteTour()
  const { advanceIfOn: advanceMultiTreeTour } = useMultiTreeTour()
  const { isSimple } = useAppMode()
  // One patrol can be recording at a time. While it is, this row leads back to
  // it instead of to the start screen.
  const activePatrols = useQuery(RealmSchema.Patrol, (rows) => rows.filtered('status == "ACTIVE"'))
  const activePatrolId: string | undefined = (activePatrols[0] as any)?.patrol_id

  const handlePatrol = () => {
    if (activePatrolId) {
      navigation.navigate('ActivePatrol', { patrolId: activePatrolId })
      props.setVisible(false)
      return
    }
    if (!checkWhetherProjectIsSelected()) {
      return
    }
    navigation.navigate('Patrols')
    props.setVisible(false)
  }

  const handleSingleTree = () => {
    if (!checkWhetherProjectIsSelected()) {
      return
    }
    // No pre-navigation location fetch here: the marker screen acquires
    // location itself on mount. Firing getCurrentPositionAsync now raced
    // the destination's own location consumers and crashed Android.
    navigation.navigate('InterventionForm', {
      id: 'single-tree-registration',
    })
    props.setVisible(false)
    advanceIfOn(TOUR_STEPS.SINGLE_TREE)
  }

  // The tour cannot reach this row by touch (it renders outside the "+"
  // button's bounds), so it calls this handler directly instead.
  useTourAction(TOUR_STEPS.SINGLE_TREE, handleSingleTree)

  const handleMonitoringPlot = () => {
    toast.hideAll()
    navigation.navigate('CreatePlot')
    props.setVisible(false)
    advancePlotTour(PLOT_TOUR_STEPS.OPTION)
  }

  // Same reason as the single tree row above: unreachable by touch from the
  // overlay, so the plot tour presses it through this handler.
  useTourAction(PLOT_TOUR_STEPS.OPTION, handleMonitoringPlot)

  const handleProjectSites = () => {
    provideLocation()
    navigation.navigate('ProjectSites')
    props.setVisible(false)
    advanceSiteTour(SITE_TOUR_STEPS.OPTION)
  }

  // Same reason as the rows above: unreachable by touch from the overlay.
  useTourAction(SITE_TOUR_STEPS.OPTION, handleProjectSites)

  const handleMultipleTrees = () => {
    if (!checkWhetherProjectIsSelected()) {
      return
    }
    // No pre-navigation location fetch here (see the single tree note above):
    // the marker screen acquires location itself on mount.
    navigation.navigate('InterventionForm', {
      id: 'multi-tree-registration',
    })
    props.setVisible(false)
    advanceMultiTreeTour(MULTI_TOUR_STEPS.OPTION)
  }

  // Same reason as the rows above: unreachable by touch from the overlay.
  useTourAction(MULTI_TOUR_STEPS.OPTION, handleMultipleTrees)



  const dispatch = useDispatch()
  const opacity = useDerivedValue(() => {
    return withTiming(props.visible ? 1 : 0, {
      duration: props.visible ? 700 : 100,
    })
  }, [props.visible])

  const animatedStyles = useAnimatedStyle(() => ({
    transform: [{ translateY: heightValue.value }],
    opacity: opacity.value,
  }))
  const toast = useToast()
  // Read live rather than at module load, so the menu is still two thirds of
  // the screen after a rotation.
  const { width: windowWidth } = useWindowDimensions()

  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>()



  const checkWhetherProjectIsSelected = () => {
    if (!currentProject.projectId && props.visible && userType) {
      toggleModal()
      return false
    }
    return true;
  }

  const provideLocation = () => {
    if (GPSLocation[0] === 0) {
      userCurrentLocation().catch((error) => { // Use .catch() to handle errors
      });
    }
  };

  const allOptions = [
    {
      svgIcon: <PatrolIcon width={SCALE_24} height={SCALE_24} />,
      key: 'patrol',
      title: activePatrolId ? i18next.t('label.patrol_active_short') : i18next.t('label.patrol'),
      coming_soon: false,
      onPress: handlePatrol,
      disabled: false,
    },
    {
      svgIcon: <ChartIcon width={SCALE_24} height={SCALE_24} />,
      key: 'monitoring_plot',
      title: i18next.t('label.monitoring_plot'),
      coming_soon: false,
      tourTargetId: PLOT_TOUR_TARGETS.ADD_OPTION,
      onPress: handleMonitoringPlot,
      disabled: false,
    },
    {
      svgIcon: <CrossArrow width={SCALE_24} height={SCALE_24} />,
      key: 'project_sites',
      title: i18next.t('label.project_sites'),
      coming_soon: false,
      tourTargetId: SITE_TOUR_TARGETS.ADD_OPTION,
      onPress: handleProjectSites,
      disabled: false,
    },
    {
      svgIcon: <Intervention width={SCALE_24} height={SCALE_24} />,
      key: 'intervention',
      title: i18next.t('label.intervention'),
      coming_soon: false,
      onPress: () => {
        if (checkWhetherProjectIsSelected()) {
          provideLocation()
          navigation.navigate('InterventionForm')
          props.setVisible(false)
        }
      },
      disabled: false,
    },
    {
      svgIcon: <SingleTreeIcon width={SCALE_24} height={SCALE_24} />,
      key: 'single_tree',
      title: isSimple ? i18next.t('label.plant_one_tree') : i18next.t('label.single_tree'),
      coming_soon: false,
      tourTargetId: TOUR_TARGETS.ADD_SINGLE_TREE,
      onPress: handleSingleTree,
      disabled: false,
    },
    {
      svgIcon: <MultipleTreeIcon width={SCALE_24} height={SCALE_24} />,
      key: 'multiple_trees',
      title: isSimple ? i18next.t('label.plant_many_trees') : i18next.t('label.multiple_trees'),
      coming_soon: false,
      tourTargetId: MULTI_TOUR_TARGETS.ADD_OPTION,
      onPress: handleMultipleTrees,
      disabled: false,
    },
  ]

  // Simple view keeps only the two planting flows. The flows themselves are
  // unchanged; this only hides the other ways in.
  const SIMPLE_OPTIONS = ['single_tree', 'multiple_trees']
  const addOptions = isSimple
    ? allOptions.filter((option) => SIMPLE_OPTIONS.includes(option.key))
    : allOptions

  const toggleModal = () => {
    dispatch(updateProjectModal(true))
  }

  const calcComponents = useMemo(() => {
    return addOptions.map((option) => {
      const row = (
        <TouchableOpacity
          key={option.key}
          style={styles.addButtonOptionWrap}
          disabled={option.disabled}
          onPress={option.onPress}>
          <View style={styles.addButtonOption}>
            <View style={styles.icon}>{option.svgIcon}</View>
            <View>
              <Text style={styles.text}>{i18next.t(option.title)}</Text>
              {option.coming_soon && (
                <Text style={styles.coming_soon}>{i18next.t('label.coming_soon')}</Text>
              )}
            </View>
          </View>
        </TouchableOpacity>
      )
      if (!option.tourTargetId) {
        return row
      }
      return (
        <TourTarget key={option.key} id={option.tourTargetId}>
          {row}
        </TourTarget>
      )
    })
  }, [addOptions])
  const ProjectName = currentProject.projectName || ''

  return (
    <Animated.View
      style={[
        styles.container,
        { width: windowWidth / 1.5 },
        animatedStyles,
      ]}>
      <Animated.View style={{ zIndex: 10 }}><>
        {!!ProjectName && (
          <View style={[styles.projectContainer, { paddingVertical: 3 }]}>
            <View style={styles.projectWrapper}>
              <View style={styles.eyeIconWrapper}>
                <EyeIcon />
              </View>
              <View style={styles.projectSection}>
                <Text style={styles.projectLabel}>
                  {i18next.t('label.project')}
                </Text>
                <Text style={styles.projectName}>{ProjectName}</Text>
              </View>
            </View>
          </View>
        )}
        {calcComponents}</></Animated.View>
    </Animated.View>
  )
}

export default AddOptionModal

const styles = StyleSheet.create({
  container: {
    overflow: 'hidden',
    position: 'absolute',
    right: 10,
    bottom: 90,
    paddingBottom: 10,
    backgroundColor: 'white',
    borderRadius: 12,
    elevation: 4,
    zIndex: 2,
  },
  addButtonOptionWrap: {
    borderRadius: 8,
    marginVertical: scaleFont(5),
    paddingLeft: 15,
    paddingRight: 15,
  },
  addButtonOption: {
    backgroundColor: '#E5F2ED',
    flexDirection: 'row',
    height: scaleSize(45),
    alignItems: 'center',
    borderRadius: 8,
  },
  icon: {
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 15,
    marginRight: 10,
  },
  text: {
    fontFamily: Typography.FONT_FAMILY_EXTRA_BOLD,
    fontSize: scaleFont(14),
    color: Colors.TEXT_COLOR,
  },
  coming_soon: {
    fontSize: scaleFont(8),
    fontFamily: Typography.FONT_FAMILY_SEMI_BOLD,
    color: Colors.NEW_PRIMARY,
  },
  projectContainer: {
    width: "100%", justifyContent: 'center', alignItems: 'center'
  },
  projectWrapper: {
    width: '98%', height: 50, backgroundColor: '#E5F2ED', borderTopLeftRadius: 10, borderTopRightRadius: 10, flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 20
  },
  eyeIconWrapper: {
    justifyContent: 'center',
    alignItems: 'center'
  },
  projectSection: {
    flex: 1,
    paddingHorizontal: 10
  },
  projectLabel: {
    fontSize: Typography.FONT_SIZE_12,
    fontFamily: Typography.FONT_FAMILY_REGULAR,
    color: Colors.NEW_PRIMARY,
  },
  projectName: {
    fontSize: Typography.FONT_SIZE_12,
    fontFamily: Typography.FONT_FAMILY_REGULAR,
  },
  divider: {
    flex: 1
  },
  projectDown: {
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 15
  }
})
