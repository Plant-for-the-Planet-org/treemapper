import React, { useRef, useState } from 'react'
import { Image, Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native'
import { StackNavigationProp } from '@react-navigation/stack'
import { useToast } from 'react-native-toast-notifications'
import Header from 'src/components/common/Header'
import CameraView, { CapturedPicture } from 'src/components/common/CameraView'
import PatrolButton from 'src/components/patrol/PatrolButton'
import i18next from 'src/locales'
import { RootStackParamList } from 'src/types/type/navigation.type'
import { Colors, Typography } from 'src/utils/constants'
import { addPatrolPhoto } from 'src/patrol/patrolStore'

const PatrolPhotoView = () => {
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>()
  const route = useRoute<RouteProp<RootStackParamList, 'PatrolPhoto'>>()
  const toast = useToast()
  const [picture, setPicture] = useState<CapturedPicture | null>(null)
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [editing, setEditing] = useState(false)
  const scrollRef = useRef<ScrollView>(null)

  const save = async () => {
    if (!picture) return
    setSaving(true)
    try {
      await addPatrolPhoto(route.params.patrolId, picture.uri, note)
      toast.show(i18next.t('label.patrol_photo_saved'), { type: 'success' })
      navigation.goBack()
    } catch {
      setSaving(false)
      toast.show(i18next.t('label.patrol_photo_failed'), { type: 'danger' })
    }
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <Header label={i18next.t('label.patrol_photo')} />
      {!picture ? (
        <CameraView takePicture={setPicture} />
      ) : (
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <ScrollView
            ref={scrollRef}
            contentContainerStyle={styles.body}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}>
            <Image source={{ uri: picture.uri }} style={styles.preview} resizeMode="cover" />
            <TextInput
              value={note}
              onChangeText={setNote}
              onFocus={() => {
                setEditing(true)
                // The preview is taller than the space left above the keyboard, so scroll the note into view.
                setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 300)
              }}
              onBlur={() => setEditing(false)}
              placeholder={i18next.t('label.patrol_photo_note')}
              placeholderTextColor={Colors.TEXT_LIGHT}
              style={styles.input}
              multiline
              maxLength={2000}
            />
            {/* A multiline field has no return-to-close, so give the keyboard a way out. */}
            {editing && (
              <Pressable style={styles.doneRow} onPress={Keyboard.dismiss} hitSlop={12}>
                <Text style={styles.done}>{i18next.t('label.patrol_done')}</Text>
              </Pressable>
            )}
            <View style={styles.actions}>
              <Pressable style={styles.retake} onPress={() => setPicture(null)} disabled={saving}>
                <Text style={styles.retakeText}>{i18next.t('label.patrol_photo_retake')}</Text>
              </Pressable>
              <PatrolButton
                label={i18next.t('label.patrol_photo_save')}
                onPress={save}
                loading={saving}
                disabled={saving}
                style={styles.saveButton}
              />
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      )}
    </SafeAreaView>
  )
}

export default PatrolPhotoView

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.WHITE },
  flex: { flex: 1 },
  body: { padding: 16 },
  preview: { width: '100%', aspectRatio: 3 / 4, borderRadius: 12, backgroundColor: Colors.GRAY_LIGHT },
  input: {
    marginTop: 16,
    minHeight: 80,
    borderWidth: 1,
    borderColor: Colors.LIGHT_BORDER_COLOR,
    borderRadius: 10,
    padding: 12,
    textAlignVertical: 'top',
    fontFamily: Typography.FONT_FAMILY_REGULAR,
    fontSize: Typography.FONT_SIZE_14,
    color: Colors.DARK_TEXT,
  },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 16 },
  retake: {
    height: 50,
    paddingHorizontal: 20,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.LIGHT_BORDER_COLOR,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retakeText: { fontFamily: Typography.FONT_FAMILY_BOLD, fontSize: Typography.FONT_SIZE_16, color: Colors.TEXT_COLOR },
  saveButton: { flex: 1 },
  doneRow: { alignSelf: 'flex-end', marginTop: 8 },
  done: { fontFamily: Typography.FONT_FAMILY_BOLD, fontSize: Typography.FONT_SIZE_14, color: Colors.NEW_PRIMARY },
})
