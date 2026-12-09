import { StyleSheet, TouchableOpacity, View, Text } from 'react-native';
import React from 'react';
import i18next from 'i18next';
import { Colors, Typography } from 'src/utils/constants';
import GpsIcon from 'assets/images/svg/GPSIcon.svg';
import useGpsStatus from 'src/hooks/useGpsStatus';

interface Props {
  showModalInfo: (b: boolean) => void;
}

const GpsAccuracyTile = (props: Props) => {
  const { showModalInfo } = props;
  // Reads the gps slice (written by useLocationPermission) through the shared
  // status hook. The tile no longer owns its own native watcher -- a leaked,
  // uncleaned watchPositionAsync here was racing the other location consumers
  // on mount and crashing Android.
  const activeState = useGpsStatus();
  const showModal = () => {
    showModalInfo(true);
  };

  return (
    <View style={styles.container}>
      <TouchableOpacity style={[styles.wrapper, { backgroundColor: activeState.color + '1A' }]} onPress={showModal}>
        <GpsIcon style={styles.iconWrapper} fill={activeState.color} />
        {/* One line, shrinking if it must: "Searching" is the longest label
            and the tile is a fixed share of the header. */}
        <Text style={styles.boldText} numberOfLines={1} adjustsFontSizeToFit>
          {i18next.t('label.gps_status_title')} <Text style={styles.lightText}>{activeState.label}</Text>
        </Text>
      </TouchableOpacity>
    </View>
  );
};

export default GpsAccuracyTile;

const styles = StyleSheet.create({
  container: {
    width: '40%',
    height: '90%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  wrapper: {
    width: '85%',
    height: '70%',
    borderRadius: 14,
    marginRight: 10,
    justifyContent: 'space-evenly',
    alignItems: 'center',
    flexDirection: 'row',
  },
  boldText: {
    color: Colors.TEXT_COLOR,
    fontFamily: Typography.FONT_FAMILY_BOLD,
    fontSize: Typography.FONT_SIZE_16
  },
  lightText: {
    color: Colors.TEXT_COLOR,
    fontFamily: Typography.FONT_FAMILY_REGULAR,
  },
  iconWrapper: {},
});