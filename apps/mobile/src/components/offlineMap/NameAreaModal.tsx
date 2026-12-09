import React, { useEffect, useState } from 'react'
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import i18next from 'src/locales'
import { Colors, Typography } from 'src/utils/constants'
import PatrolButton from 'src/components/patrol/PatrolButton'

interface Props {
  visible: boolean
  /** Prefilled; the person can change it or keep it. */
  suggestedName: string
  /** Shown if they clear the field. */
  fallbackName: string
  summary: string
  note?: string | null
  saving: boolean
  onCancel: () => void
  onConfirm: (name: string) => void
}

const MAX_NAME = 60

/**
 * The last step before a download: a name, and one more look at the size.
 * Kept out of the map screen so the keyboard never resizes the map while the
 * area is being framed.
 */
const NameAreaModal = ({
  visible,
  suggestedName,
  fallbackName,
  summary,
  note,
  saving,
  onCancel,
  onConfirm,
}: Props) => {
  const [name, setName] = useState(suggestedName)
  const [touched, setTouched] = useState(false)

  // A suggestion can arrive after the dialog opens (the place name lookup).
  // It fills the field only until the person types.
  useEffect(() => {
    if (!touched) setName(suggestedName)
  }, [suggestedName, touched])

  useEffect(() => {
    if (visible) setTouched(false)
  }, [visible])

  const confirm = () => onConfirm((name.trim() || fallbackName).slice(0, MAX_NAME))

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={saving ? undefined : onCancel}>
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={StyleSheet.absoluteFill} onPress={saving ? undefined : onCancel} />
        <View style={styles.card}>
          <Text style={styles.title}>{i18next.t('label.offline_name_title')}</Text>
          <Text style={styles.label}>{i18next.t('label.offline_name_label')}</Text>
          <TextInput
            value={name}
            onChangeText={(text) => {
              setTouched(true)
              setName(text)
            }}
            placeholder={fallbackName}
            placeholderTextColor={Colors.TEXT_LIGHT}
            style={styles.input}
            maxLength={MAX_NAME}
            autoFocus
            selectTextOnFocus
            returnKeyType="done"
            onSubmitEditing={confirm}
            editable={!saving}
          />
          <Text style={styles.summary}>{summary}</Text>
          {!!note && <Text style={styles.note}>{note}</Text>}
          <PatrolButton
            label={i18next.t('label.offline_start_download')}
            onPress={confirm}
            loading={saving}
            style={styles.primary}
          />
          <Pressable onPress={onCancel} disabled={saving} style={styles.secondary} hitSlop={8}>
            <Text style={[styles.secondaryText, saving && styles.disabledText]}>
              {i18next.t('label.offline_keep_editing')}
            </Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}

export default NameAreaModal

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    backgroundColor: Colors.WHITE,
    borderRadius: 14,
    padding: 20,
  },
  title: {
    fontFamily: Typography.FONT_FAMILY_BOLD,
    fontSize: Typography.FONT_SIZE_18,
    color: Colors.DARK_TEXT,
    marginBottom: 16,
  },
  label: {
    fontFamily: Typography.FONT_FAMILY_SEMI_BOLD,
    fontSize: Typography.FONT_SIZE_12,
    color: Colors.TEXT_LIGHT,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderColor: Colors.LIGHT_BORDER_COLOR,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: Platform.OS === 'ios' ? 12 : 8,
    fontFamily: Typography.FONT_FAMILY_REGULAR,
    fontSize: Typography.FONT_SIZE_16,
    color: Colors.DARK_TEXT,
  },
  summary: {
    marginTop: 14,
    fontFamily: Typography.FONT_FAMILY_SEMI_BOLD,
    fontSize: Typography.FONT_SIZE_14,
    color: Colors.TEXT_COLOR,
  },
  note: {
    marginTop: 4,
    fontFamily: Typography.FONT_FAMILY_REGULAR,
    fontSize: Typography.FONT_SIZE_14,
    color: Colors.WARNING,
  },
  primary: { marginTop: 18 },
  secondary: { alignSelf: 'center', marginTop: 14, padding: 4 },
  secondaryText: {
    fontFamily: Typography.FONT_FAMILY_SEMI_BOLD,
    fontSize: Typography.FONT_SIZE_14,
    color: Colors.TEXT_COLOR,
  },
  disabledText: { opacity: 0.5 },
})
