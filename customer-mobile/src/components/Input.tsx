/**
 * BaaS Customer Mobile — Form Input Component
 * Clean, stable organic input with robust touch handling and focus management.
 */
import React, { useState, useRef, useImperativeHandle, forwardRef } from 'react';
import {
  View,
  TextInput,
  Text,
  StyleSheet,
  TouchableOpacity,
  Pressable,
  TextInputProps,
  ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

export interface InputRef {
  focus: () => void;
  blur: () => void;
  isFocused: () => boolean;
}

interface InputProps extends TextInputProps {
  label: string;
  labelIcon?: keyof typeof Ionicons.glyphMap;
  error?: string | null;
  leftIcon?: keyof typeof Ionicons.glyphMap;
  isPassword?: boolean;
  containerStyle?: ViewStyle;
}

export const Input = forwardRef<InputRef, InputProps>(({
  label,
  labelIcon,
  error,
  leftIcon,
  isPassword = false,
  containerStyle,
  onFocus,
  onBlur,
  ...props
}, ref) => {
  const [isFocused, setIsFocused] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const internalInputRef = useRef<any>(null);

  useImperativeHandle(ref, () => ({
    focus: () => internalInputRef.current?.focus(),
    blur: () => internalInputRef.current?.blur(),
    isFocused: () => internalInputRef.current?.isFocused() ?? false,
  }));

  const handlePressWrapper = () => {
    internalInputRef.current?.focus();
  };

  const handleFocus = (e: any) => {
    setIsFocused(true);
    onFocus?.(e);
  };

  const handleBlur = (e: any) => {
    setIsFocused(false);
    onBlur?.(e);
  };

  const activeColor = error ? '#EF4444' : isFocused ? '#16A34A' : '#E2E8F0';
  const iconColor = error ? '#EF4444' : isFocused ? '#16A34A' : '#94A3B8';

  return (
    <View style={[styles.container, containerStyle]}>
      {/* Label with Green Outline Icon */}
      <View style={styles.labelRow}>
        {labelIcon && (
          <Ionicons
            name={labelIcon}
            size={18}
            color={error ? '#EF4444' : '#16A34A'}
            style={styles.labelIcon}
          />
        )}
        <Text style={[styles.labelText, error ? styles.labelError : null]}>
          {label}
        </Text>
      </View>

      {/* Pill-shaped Input Container - Pressable to prevent Android focus jump */}
      <Pressable
        onPress={handlePressWrapper}
        style={[
          styles.inputWrapper,
          {
            borderColor: activeColor,
            backgroundColor: isFocused ? '#FFFFFF' : '#F8FAFC',
          },
          error ? styles.inputWrapperError : null,
        ]}
      >
        {leftIcon && (
          <Ionicons
            name={leftIcon}
            size={19}
            color={iconColor}
            style={styles.leftIcon}
          />
        )}

        <TextInput
          ref={internalInputRef}
          style={styles.textInput}
          placeholderTextColor="#94A3B8"
          onFocus={handleFocus}
          onBlur={handleBlur}
          secureTextEntry={isPassword && !showPassword}
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          {...props}
        />

        {isPassword && (
          <TouchableOpacity
            style={styles.rightIcon}
            onPress={() => setShowPassword((prev) => !prev)}
            activeOpacity={0.7}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <Ionicons
              name={showPassword ? 'eye-off-outline' : 'eye-outline'}
              size={20}
              color={iconColor}
            />
          </TouchableOpacity>
        )}
      </Pressable>

      {error ? (
        <View style={styles.errorRow}>
          <Ionicons name="alert-circle" size={13} color="#EF4444" />
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}
    </View>
  );
});

Input.displayName = 'Input';

const styles = StyleSheet.create({
  container: {
    marginBottom: 16,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  labelIcon: {
    marginRight: 8,
  },
  labelText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
    letterSpacing: -0.1,
  },
  labelError: {
    color: '#EF4444',
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderRadius: 26,
    paddingHorizontal: 18,
    height: 52,
  },
  inputWrapperError: {
    backgroundColor: '#FEF2F2',
  },
  leftIcon: {
    marginRight: 10,
  },
  rightIcon: {
    padding: 4,
    marginLeft: 6,
  },
  textInput: {
    flex: 1,
    fontSize: 15,
    fontWeight: '500',
    color: '#0F172A',
    height: '100%',
    paddingVertical: 0, // Fix vertical alignment on Android
  },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
    marginLeft: 14,
    gap: 4,
  },
  errorText: {
    fontSize: 12,
    color: '#EF4444',
    fontWeight: '500',
  },
});
